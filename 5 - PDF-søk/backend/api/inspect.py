"""Ferdig: endepunktene bak siden «Under panseret» i frontend.

    POST /api/inspect/trace?q=...&k=10        – kjør et søk og få med alt som skjedde underveis
    GET  /api/inspect/overview                – status for Postgres, OpenSearch og koden deres
    GET  /api/inspect/indices/{name}/docs     – bla i dokumentene i en indeks

Dere trenger ikke å endre denne filen.
"""

import ast
import inspect as pyinspect
import re
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException

from shared import db, solution
from shared.opensearch import create_client
from shared.tracing import span, start_trace, summarize

router = APIRouter(prefix="/api/inspect")
client = create_client()

BACKEND = Path(__file__).parent.parent
STUDENT_FUNCTIONS = [
    ("search", "sokemotor/sok.py"),
    ("setup_index", "sokemotor/indeksering.py"),
    ("process_pdf", "sokemotor/indeksering.py"),
]


@router.post("/trace")
def trace(q: str, k: int = 10):
    from api.main import run_search  # unngår sirkulær import

    mode = db.get_mode()

    started = time.perf_counter()
    results, error = None, None
    with start_trace() as t:
        try:
            with span("search()", "search", {"query": q, "k": k}) as s:
                results = run_search(q, k)
                s["response"] = summarize(results, max_string=1000)
        except Exception as e:  # noqa: BLE001 – feilen vises i frontend
            error = t.spans[0]["error"] if t.spans and t.spans[0]["error"] else {"type": type(e).__name__, "message": str(e)}
    return {
        "query": q,
        "k": k,
        "mode": mode,
        "total_ms": round((time.perf_counter() - started) * 1000, 2),
        "results": summarize(results, max_string=1000) if results is not None else None,
        "error": error,
        "spans": t.spans,
    }


def _implemented(path: Path, name: str) -> bool | None:
    """Sjekker om funksjonen fortsatt bare er `raise NotImplementedError(...)`."""
    try:
        tree = ast.parse(path.read_text())
    except (OSError, SyntaxError):
        return None
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == name:
            body = [n for n in node.body if not (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant))]
            if len(body) == 1 and isinstance(body[0], ast.Raise):
                exc = body[0].exc
                target = exc.func if isinstance(exc, ast.Call) else exc
                return not (isinstance(target, ast.Name) and target.id == "NotImplementedError")
            return True
    return False


def _postgres() -> dict:
    try:
        docs = db.list_documents()
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)}
    return {
        "ok": True,
        "documents": docs,
        "counts": {
            "total": len(docs),
            "indexed": sum(1 for d in docs if d["indexed_at"]),
            "failed": sum(1 for d in docs if d["index_error"]),
            "pending": sum(1 for d in docs if not d["indexed_at"] and not d["index_error"]),
        },
    }


def _hidden_indices() -> set[str]:
    """Løsningsforslagets indeks skal ikke synes i frontend når bryteren er av."""
    active = db.get_mode() == "solution" and solution.available()
    return set() if active else {solution.SOLUTION_INDEX}


def _opensearch() -> dict:
    hidden = _hidden_indices()
    try:
        info = client.info()
        indices = client.cat.indices(format="json", bytes="b")
        shards = client.cat.shards(format="json")
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)}
    user_indices = sorted(
        (
            {
                "name": i["index"],
                "docs": int(i.get("docs.count") or 0),
                "size_bytes": int(i.get("store.size") or 0),
                "health": i.get("health"),
            }
            for i in indices
            if not i["index"].startswith(".") and not i["index"].startswith("top_queries")
            and i["index"] not in hidden
        ),
        key=lambda i: i["name"],
    )
    # Helse regnes ut fra indeksene som vises – ikke hele klyngen – så en skjult
    # indeks (løsningsforslaget) ikke påvirker statusen.
    visible = {i["name"] for i in user_indices}
    visible_shards = [s for s in shards if s["index"] in visible]
    unassigned = [s for s in visible_shards if s["state"] == "UNASSIGNED"]
    if any(s["prirep"] == "p" for s in unassigned):
        status = "red"
    elif unassigned:
        status = "yellow"
    else:
        status = "green"
    return {
        "ok": True,
        "version": info.get("version", {}).get("number"),
        "health": status,
        "nodes": len({s["node"] for s in shards if s.get("node")}) or 1,
        "active_primary_shards": sum(1 for s in visible_shards if s["prirep"] == "p" and s["state"] == "STARTED"),
        "unassigned_shards": len(unassigned),
        "indices": user_indices,
    }


def _index_details(name: str) -> dict | None:
    try:
        if not client.indices.exists(index=name):
            return None
        mapping = client.indices.get_mapping(index=name)[name]["mappings"]
        settings = client.indices.get_settings(index=name)[name]["settings"]["index"]
        count = client.count(index=name)["count"]
    except Exception as e:  # noqa: BLE001
        return {"name": name, "error": str(e)}
    interesting = {k: settings[k] for k in ("knn", "analysis", "number_of_shards", "creation_date") if k in settings}
    return {"name": name, "count": count, "mapping": mapping, "settings": interesting}



def _participant_index_name() -> str | None:
    """INDEX_NAME fra sokemotor/felles.py – deltakerne kan ha fjernet eller endret den."""
    try:
        from sokemotor import felles

        name = getattr(felles, "INDEX_NAME", None)
        return name if isinstance(name, str) else None
    except Exception:  # noqa: BLE001
        return None


@router.get("/overview")
def overview():
    from api.main import mode_status  # unngår sirkulær import

    mode = mode_status()
    use_solution = mode["mode"] == "solution"
    main_index = solution.SOLUTION_INDEX if use_solution else _participant_index_name()
    os_status = _opensearch()
    names = [i["name"] for i in os_status.get("indices", [])]
    index_name = main_index if main_index in names else (names[0] if names else None)
    if use_solution:
        code = {
            name: {"file": f"fasilitator/losning/{Path(file).name}", "implemented": True}
            for name, file in STUDENT_FUNCTIONS
        }
    else:
        code = {
            name: {"file": f"backend/{file}", "implemented": _implemented(BACKEND / file, name)}
            for name, file in STUDENT_FUNCTIONS
        }
    return {
        "index_name": main_index,
        "mode": mode,
        "postgres": _postgres(),
        "opensearch": os_status,
        "index": _index_details(index_name) if index_name else None,
        "code": code,
    }


@router.get("/indices/{name}/docs")
def docs(name: str, offset: int = 0, size: int = 10, page: int | None = None, doc_id: str | None = None):
    if name in _hidden_indices():
        raise HTTPException(404, "Fant ikke indeksen")
    size = max(1, min(size, 50))
    try:
        if doc_id:
            doc = client.get(index=name, id=doc_id)
            return {"total": 1, "docs": [summarize({"_id": doc["_id"], "_source": doc["_source"]}, max_string=4000)]}
        query = {"term": {"page": page}} if page is not None else {"match_all": {}}
        response = client.search(
            index=name,
            body={
                "from": offset,
                "size": size,
                "query": query,
                "sort": [{"page": {"order": "asc", "unmapped_type": "integer"}}, "_doc"],
            },
        )
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"{type(e).__name__}: {e}")
    hits = response["hits"]
    return {
        "total": hits["total"]["value"],
        "docs": [summarize({"_id": h["_id"], "_source": h["_source"]}, max_string=4000) for h in hits["hits"]],
    }


def _module_details(module) -> dict:
    constants = {}
    for name, value in vars(module).items():
        if not name.isupper():
            continue
        if isinstance(value, re.Pattern):
            constants[name] = value.pattern
        elif isinstance(value, (str, int, float, dict, list, tuple)):
            constants[name] = value
    functions = []
    for name, fn in vars(module).items():
        if pyinspect.isfunction(fn) and fn.__module__ == module.__name__:
            functions.append({"name": name, "doc": pyinspect.getdoc(fn), "source": pyinspect.getsource(fn)})
    return {"doc": pyinspect.getdoc(module), "constants": constants, "functions": functions}


@router.get("/solution")
def solution_details():
    """Detaljer om løsningsforslaget – bare tilgjengelig når bryteren er på."""
    if db.get_mode() != "solution" or not solution.available():
        raise HTTPException(404, "Løsningsforslaget er ikke aktivt")
    details = {key: _module_details(solution.load(name)) for key, name in (("search", "sok"), ("pipeline", "indeksering"))}
    try:
        agg = client.search(
            index=solution.SOLUTION_INDEX,
            body={"size": 0, "aggs": {
                "types": {"terms": {"field": "type"}},
                "pages": {"cardinality": {"field": "page"}},
                "ocr": {"filter": {"term": {"ocr": True}}, "aggs": {"pages": {"cardinality": {"field": "page"}}}},
            }},
        )["aggregations"]
        details["index"] = {
            "name": solution.SOLUTION_INDEX,
            "types": {b["key"]: b["doc_count"] for b in agg["types"]["buckets"]},
            "pages": agg["pages"]["value"],
            "ocr_pages": agg["ocr"]["pages"]["value"],
        }
    except Exception:  # noqa: BLE001 – indeksen er kanskje ikke bygget ennå
        details["index"] = None
    return details
