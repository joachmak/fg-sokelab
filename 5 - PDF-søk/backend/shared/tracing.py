"""Ferdig: sporing av hva som skjer under et søk – brukes av siden «Under panseret».

Dere trenger ikke å bruke denne modulen. Sporingen skjer automatisk:

- Alle kall gjennom OpenSearch-klienten (`shared.opensearch.create_client()`)
  logges med request, respons og tid.
- Alle kall til `encode()`/`predict()` på modeller fra `shared.models` logges
  med modellnavn, input og tid.

Vil dere måle et eget steg (f.eks. RRF-sammenslåingen), kan dere bruke `span`:

    from shared.tracing import span

    with span("RRF-sammenslåing"):
        ...

Sporingen er bare aktiv når et søk kjøres fra «Under panseret». Ellers gjør
den ingenting.
"""

import contextvars
import json
import re
import time
import traceback
from contextlib import contextmanager

from opensearchpy import Transport

_current: contextvars.ContextVar["Trace | None"] = contextvars.ContextVar("trace", default=None)

MAX_STRING = 500
MAX_LIST = 60
VECTOR_MIN_LEN = 16
VECTOR_PREVIEW = 6


class Trace:
    def __init__(self) -> None:
        self.t0 = time.perf_counter()
        self.spans: list[dict] = []
        self._stack: list[int] = []

    def now_ms(self) -> float:
        return (time.perf_counter() - self.t0) * 1000

    def open(self, type_: str, name: str, request=None) -> dict:
        s = {
            "id": len(self.spans),
            "parent": self._stack[-1] if self._stack else None,
            "type": type_,
            "name": name,
            "start_ms": round(self.now_ms(), 2),
            "duration_ms": None,
            "request": summarize(request) if request is not None else None,
            "response": None,
            "error": None,
        }
        self.spans.append(s)
        self._stack.append(s["id"])
        return s

    def close(self, s: dict, response=None, error: BaseException | None = None, **extra) -> None:
        s["duration_ms"] = round(self.now_ms() - s["start_ms"], 2)
        if response is not None:
            s["response"] = summarize(response)
        if error is not None:
            s["error"] = {
                "type": type(error).__name__,
                "message": str(error),
                "traceback": "".join(traceback.format_exception(error)),
            }
            if hint := error_hint(error):
                s["error"]["hint"] = hint
        s.update(extra)
        if self._stack and self._stack[-1] == s["id"]:
            self._stack.pop()


def error_hint(error: BaseException) -> str | None:
    """En forklaring på vanlige feil som ellers bare gir en lang traceback."""
    match = re.search(r"no such index \[([^\]]+)\]", str(error))
    if match:
        return (
            f"Indeksen «{match.group(1)}» finnes ikke enda. Den lages først når det finnes en PDF å indeksere. "
            "Last opp PDF-en i fanen Dokumenter (etter «docker compose down -v» er også PDF-ene borte), "
            "og vent til indekseringen er ferdig."
        )
    return None


def current() -> Trace | None:
    return _current.get()


@contextmanager
def start_trace():
    trace = Trace()
    token = _current.set(trace)
    try:
        yield trace
    finally:
        _current.reset(token)


@contextmanager
def span(name: str, type_: str = "custom", request=None):
    """Mål tiden på et eget steg. Gjør ingenting hvis sporing ikke er aktiv."""
    trace = current()
    if trace is None:
        yield None
        return
    s = trace.open(type_, name, request)
    try:
        yield s
    except BaseException as e:
        trace.close(s, error=e)
        raise
    trace.close(s)


# ---------------------------------------------------------------------------
# Gjøre store payloads lesbare
# ---------------------------------------------------------------------------

def _is_number(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def summarize(obj, max_list: int = MAX_LIST, max_string: int = MAX_STRING):
    """Kapper vektorer, lange tekster og lange lister, så de kan vises i nettleseren."""
    if hasattr(obj, "tolist"):  # numpy-array
        obj = obj.tolist()
    if isinstance(obj, dict):
        return {str(k): summarize(v, max_list, max_string) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        if len(obj) >= VECTOR_MIN_LEN and all(_is_number(x) for x in obj):
            return {"__vector__": len(obj), "preview": [round(float(x), 4) for x in obj[:VECTOR_PREVIEW]]}
        items = [summarize(x, max_list, max_string) for x in obj[:max_list]]
        if len(obj) > max_list:
            items.append({"__more__": len(obj) - max_list})
        return items
    if isinstance(obj, (bytes, bytearray)):
        return {"__bytes__": len(obj)}
    if isinstance(obj, str):
        if len(obj) > max_string:
            return {"__text__": obj[:max_string], "length": len(obj)}
        return obj
    if obj is None or isinstance(obj, (bool, int, float)):
        return obj
    return repr(obj)[:max_string]


def _summarize_body(url: str, body):
    if isinstance(body, (bytes, bytearray)):
        body = body.decode("utf-8", errors="replace")
    if isinstance(body, str) and url.rstrip("/").endswith("_bulk"):
        lines = [line for line in body.splitlines() if line.strip()]
        parsed = []
        for line in lines[:6]:
            try:
                parsed.append(json.loads(line))
            except json.JSONDecodeError:
                parsed.append(line)
        return {"__bulk__": len(lines), "first_lines": parsed}
    if isinstance(body, str):
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            return body
    return body


# ---------------------------------------------------------------------------
# OpenSearch-transport som logger alle kall
# ---------------------------------------------------------------------------

class TracingTransport(Transport):
    def perform_request(self, method, url, params=None, body=None, *args, **kwargs):
        trace = current()
        if trace is None:
            return super().perform_request(method, url, params, body, *args, **kwargs)

        request = {"method": method, "url": url}
        if params:
            request["params"] = dict(params)
        if body is not None:
            request["body"] = _summarize_body(url, body)
        s = trace.open("opensearch", f"{method} {url}", request)
        try:
            response = super().perform_request(method, url, params, body, *args, **kwargs)
        except Exception as e:
            status = getattr(e, "status_code", None)
            trace.close(s, error=e, status=status if isinstance(status, int) else None,
                        response_body=summarize(getattr(e, "info", None)))
            raise

        extra = {"status": 200}
        if isinstance(response, dict):
            if "took" in response:
                extra["took_ms"] = response["took"]
            hits = response.get("hits")
            if isinstance(hits, dict):
                total = hits.get("total")
                extra["hits_total"] = total.get("value") if isinstance(total, dict) else total
                extra["hits_returned"] = len(hits.get("hits") or [])
        trace.close(s, response=response, **extra)
        return response
