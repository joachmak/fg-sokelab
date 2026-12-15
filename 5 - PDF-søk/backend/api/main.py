"""Ferdig: søke-API-et (FastAPI). Frontend snakker kun med dette API-et.

Endepunkter:
    GET  /api/documents                  – liste over opplastede PDF-er og status
    POST /api/documents                  – last opp en PDF (lagres i Postgres)
    POST /api/reindex                    – be indekseringsmodulen indeksere alt på nytt
    GET  /api/search?q=...&k=10          – søk (kaller sokemotor.sok.search)
    GET  /api/pages/{filename}/{page}.png – bilde av en side, til visning i frontend
    GET  /api/eval/dev                   – kjør evaluering mot dev-settet
    POST /api/eval                       – kjør evaluering mot en opplastet fasit
    GET  /api/team, PUT /api/team        – gruppenavnet (settes én gang, lagres i backend/gruppenavn.txt)
    POST /api/submit                     – kjør det skjulte testsettet og send til leaderboardet
    GET  /api/mode, PUT /api/mode        – bryteren deres kode ⇄ løsningsforslaget (fasilitator)
    /api/inspect/...                     – siden «Under panseret» (se inspect.py)

Dere trenger ikke å endre denne filen – søkelogikken hører hjemme i sokemotor/sok.py.
"""

import json
import os
import threading
import traceback
import urllib.error
import urllib.request
from functools import lru_cache
from pathlib import Path

import pymupdf
from fastapi import Body, FastAPI, HTTPException, UploadFile
from fastapi.responses import Response

from api.evaluation import run_evaluation
from api.inspect import router as inspect_router
from shared import db, solution
from shared.opensearch import create_client
from shared.tracing import error_hint
from sokemotor import sok as search_module

DEV_QRELS_PATH = Path(__file__).parent.parent / "data" / "dev-qrels.json"
LEADERBOARD_URL = os.getenv("LEADERBOARD_URL", "").rstrip("/")
# Ligger i bind-mountet backend/-mappe (ikke et Docker-volum), så navnet overlever restart og `down -v`.
TEAM_PATH = Path(__file__).parent.parent / "gruppenavn.txt"

app = FastAPI(title="Søkelab – PDF-søk")
client = create_client()
app.include_router(inspect_router)
db.ensure_schema()


def active_search_module():
    """Deltakernes sokemotor/sok.py – eller løsningsforslaget hvis bryteren er slått på."""
    if db.get_mode() == "solution" and solution.available():
        return solution.load("sok")
    return search_module


def run_search(query: str, k: int) -> list[dict]:
    results = active_search_module().search(client, query, k)
    if not isinstance(results, list):
        raise TypeError(f"search() må returnere en liste, fikk {type(results).__name__}")
    return results


@app.get("/api/health")
def health():
    return {"ok": True}


def mode_status() -> dict:
    available = solution.available()
    return {
        "mode": db.get_mode() if available else "participant",
        "solution_available": available,
        "solution_dir": "fasilitator/losning/",
        "solution_index_name": solution.SOLUTION_INDEX,
        "solution_index": db.solution_counts(),
    }


@app.get("/api/mode")
def get_mode():
    return mode_status()


@app.put("/api/mode")
def put_mode(mode: str = Body(..., embed=True)):
    if mode not in ("participant", "solution"):
        raise HTTPException(400, "mode må være «participant» eller «solution»")
    if mode == "solution" and not solution.available():
        raise HTTPException(400, "Fant ikke løsningsforslaget i fasilitator/losning/")
    db.set_mode(mode)
    return mode_status()


@app.get("/api/documents")
def documents():
    return db.list_documents()


@app.post("/api/documents")
async def upload(file: UploadFile):
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(400, "Bare PDF-filer støttes")
    content = await file.read()
    doc_id = db.insert_document(file.filename, content)
    return {"id": doc_id, "filename": file.filename}


@app.post("/api/reindex")
def reindex():
    db.request_reindex()
    return {"ok": True}


@app.get("/api/search")
def search(q: str, k: int = 10):
    try:
        return {"query": q, "results": run_search(q, k)}
    except NotImplementedError as e:
        raise HTTPException(501, str(e))
    except Exception as e:
        if hint := error_hint(e):
            raise HTTPException(409, hint)
        raise HTTPException(500, traceback.format_exc())


# PyMuPDF er ikke trådsikker, og FastAPI kjører synkrone endepunkter i flere tråder.
_pdf_lock = threading.Lock()
_open_pdfs: dict[str, pymupdf.Document] = {}


def open_pdf(filename: str) -> pymupdf.Document | None:
    if filename not in _open_pdfs:
        content = db.get_latest_content_by_filename(filename)
        if content is None:
            return None
        _open_pdfs[filename] = pymupdf.open(stream=content, filetype="pdf")
    return _open_pdfs[filename]


@lru_cache(maxsize=1024)
def render_page(filename: str, page: int, dpi: int) -> bytes:
    with _pdf_lock:
        pdf = open_pdf(filename)
        if pdf is None or not 1 <= page <= pdf.page_count:
            raise HTTPException(404, "Fant ikke siden")
        return pdf[page - 1].get_pixmap(dpi=dpi).tobytes("png")


@app.get("/api/pages/{filename}/{page}.png")
def page_image(filename: str, page: int, dpi: int = 50):
    dpi = max(30, min(dpi, 150))
    return Response(render_page(filename, page, dpi), media_type="image/png")


@app.get("/api/eval/dev")
def eval_dev():
    qrels = json.loads(DEV_QRELS_PATH.read_text())
    mode = mode_status()["mode"]  # les modus før kjøringen, ikke etter
    return {**run_evaluation(qrels, run_search), "mode": mode}


@app.post("/api/eval")
async def eval_uploaded(file: UploadFile):
    try:
        qrels = json.loads(await file.read())
    except json.JSONDecodeError:
        raise HTTPException(400, "Fasiten må være gyldig JSON")
    mode = mode_status()["mode"]
    return {**run_evaluation(qrels, run_search), "mode": mode}


def leaderboard_request(path: str, payload: dict | None = None) -> dict:
    """GET (eller POST med JSON) mot leaderboardet. Feilmeldinger derfra sendes videre til frontend."""
    if not LEADERBOARD_URL:
        raise HTTPException(500, "LEADERBOARD_URL er ikke satt i docker-compose.yml")
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        LEADERBOARD_URL + path,
        data=data,
        headers={"Content-Type": "application/json"} if data else {},
        method="POST" if data else "GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return json.loads(res.read())
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read()).get("detail")
        except Exception:  # noqa: BLE001
            detail = None
        raise HTTPException(e.code, detail or f"Leaderboardet svarte med HTTP {e.code}")
    except urllib.error.URLError as e:
        raise HTTPException(502, f"Får ikke kontakt med leaderboardet ({LEADERBOARD_URL}): {e.reason}")


def read_team() -> str | None:
    try:
        return TEAM_PATH.read_text(encoding="utf-8").strip() or None
    except FileNotFoundError:
        return None


@app.get("/api/team")
def get_team():
    # Leaderboard-URL-en følger med, så frontend kan lenke til den
    return {"team": read_team(), "leaderboard_url": LEADERBOARD_URL or None}


@app.put("/api/team")
def put_team(team: str = Body(..., embed=True)):
    """Sett gruppenavnet. Det kan bare settes én gang – slett backend/gruppenavn.txt for å endre det."""
    team = team.strip()
    if not 1 <= len(team) <= 40:
        raise HTTPException(400, "Gruppenavnet må være mellom 1 og 40 tegn")
    if read_team() is not None:
        raise HTTPException(409, f"Gruppenavnet er allerede satt til «{read_team()}» og kan ikke endres")
    TEAM_PATH.write_text(team + "\n", encoding="utf-8")
    return {"team": team}


@app.post("/api/submit")
def submit():
    """Hent spørsmålene i det skjulte testsettet, kjør søket og la leaderboardet regne ut scoren.

    Fasiten forlater aldri leaderboardet – vi sender bare sidene søket returnerte.
    """
    team = read_team()
    if team is None:
        raise HTTPException(400, "Gruppenavnet er ikke satt – last inn siden på nytt for å sette det")
    testset = leaderboard_request("/api/testset")
    mode = mode_status()["mode"]

    results: dict[str, list[dict]] = {}
    for q in testset["queries"]:
        try:
            hits = run_search(q["query"], 10)
        except Exception:  # noqa: BLE001 – et spørsmål som feiler gir bare 0 i score
            hits = []
        results[q["id"]] = [
            {"filename": h.get("filename"), "page": h.get("page")} for h in hits[:10] if isinstance(h, dict)
        ]

    response = leaderboard_request("/api/submit", {"team": team, "mode": mode, "results": results})
    return {**response, "leaderboard_url": LEADERBOARD_URL}
