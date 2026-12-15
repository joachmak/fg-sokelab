"""Ferdig: endepunktene bak siden «Under panseret» i frontend.

    POST /api/inspect/trace?q=...&k=10        – kjør et søk og få med alt som skjedde underveis
    GET  /api/inspect/overview                – status for Postgres, OpenSearch og koden deres
    GET  /api/inspect/indices/{name}/docs     – bla i dokumentene i en indeks

Dere trenger ikke å endre denne filen.
"""

import ast
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException

from shared import db
from shared.config import INDEX_NAME
from shared.opensearch import create_client
from shared.tracing import span, start_trace, summarize

router = APIRouter(prefix="/api/inspect")
client = create_client()

BACKEND = Path(__file__).parent.parent
STUDENT_FUNCTIONS = [
    ("search", "api/search.py"),
    ("setup_index", "indexer/pipeline.py"),
    ("process_pdf", "indexer/pipeline.py"),
]


@router.post("/trace")
def trace(q: str, k: int = 10):
    from api.main import run_search  # unngår sirkulær import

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
        "index": INDEX_NAME,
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


def _opensearch() -> dict:
    try:
        info = client.info()
        health = client.cluster.health()
        indices = client.cat.indices(format="json", bytes="b")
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
        ),
        key=lambda i: i["name"],
    )
    return {
        "ok": True,
        "version": info.get("version", {}).get("number"),
        "health": health.get("status"),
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


@router.get("/overview")
def overview():
    os_status = _opensearch()
    names = [i["name"] for i in os_status.get("indices", [])]
    index_name = INDEX_NAME if INDEX_NAME in names else (names[0] if names else None)
    return {
        "index_name": INDEX_NAME,
        "postgres": _postgres(),
        "opensearch": os_status,
        "index": _index_details(index_name) if index_name else None,
        "code": {
            name: {"file": f"backend/{file}", "implemented": _implemented(BACKEND / file, name)}
            for name, file in STUDENT_FUNCTIONS
        },
    }


@router.get("/indices/{name}/docs")
def docs(name: str, offset: int = 0, size: int = 10, page: int | None = None, doc_id: str | None = None):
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
