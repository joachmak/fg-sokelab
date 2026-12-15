"""Ferdig: søke-API-et (FastAPI). Frontend snakker kun med dette API-et.

Endepunkter:
    GET  /api/documents                  – liste over opplastede PDF-er og status
    POST /api/documents                  – last opp en PDF (lagres i Postgres)
    POST /api/reindex                    – be indekseringsmodulen indeksere alt på nytt
    GET  /api/search?q=...&k=10          – søk (kaller search.search)
    GET  /api/pages/{filename}/{page}.png – bilde av en side, til visning i frontend
    GET  /api/eval/dev                   – kjør evaluering mot dev-settet
    POST /api/eval                       – kjør evaluering mot en opplastet fasit
    /api/inspect/...                     – siden «Under panseret» (se inspect.py)

Dere trenger ikke å endre denne filen – søkelogikken hører hjemme i search.py.
"""

import json
import threading
import traceback
from functools import lru_cache
from pathlib import Path

import pymupdf
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.responses import Response

from api import search as search_module
from api.evaluation import run_evaluation
from api.inspect import router as inspect_router
from shared import db
from shared.opensearch import create_client

DEV_QRELS_PATH = Path(__file__).parent.parent / "data" / "dev-qrels.json"

app = FastAPI(title="Søkelab – PDF-søk")
client = create_client()
app.include_router(inspect_router)


def run_search(query: str, k: int) -> list[dict]:
    results = search_module.search(client, query, k)
    if not isinstance(results, list):
        raise TypeError(f"search() må returnere en liste, fikk {type(results).__name__}")
    return results


@app.get("/api/health")
def health():
    return {"ok": True}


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
    except Exception:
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
    return run_evaluation(qrels, run_search)


@app.post("/api/eval")
async def eval_uploaded(file: UploadFile):
    try:
        qrels = json.loads(await file.read())
    except json.JSONDecodeError:
        raise HTTPException(400, "Fasiten må være gyldig JSON")
    return run_evaluation(qrels, run_search)
