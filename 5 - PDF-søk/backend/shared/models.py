"""Ferdig: hjelpefunksjoner for å laste ML-modeller én gang per prosess.

Modeller er trege å laste, så vi cacher dem. Eksempel:

    from shared.models import sentence_model
    model = sentence_model("sentence-transformers/all-MiniLM-L6-v2")
    vectors = model.encode(["en tekst", "en annen tekst"])

Forhåndsnedlastede modeller (se download_models.py):
    - sentence-transformers/all-MiniLM-L6-v2   (tekst, 384 dim)
    - BAAI/bge-small-en-v1.5                   (tekst, 384 dim)
    - sentence-transformers/clip-ViT-B-32      (bilde + tekst, 512 dim)
    - cross-encoder/ms-marco-MiniLM-L-6-v2     (reranking)

Modellene pakkes inn slik at «Under panseret» kan vise hvor lang tid
`encode()`/`predict()` tar. Ellers oppfører de seg helt som vanlig.
"""

from functools import lru_cache

from sentence_transformers import CrossEncoder, SentenceTransformer

from shared.tracing import current, span


def _describe_input(x):
    if isinstance(x, str):
        return x
    if isinstance(x, (list, tuple)):
        if x and all(isinstance(i, str) for i in x):
            return {"texts": len(x), "first": x[0]}
        if x and all(isinstance(i, (list, tuple)) and len(i) == 2 for i in x):
            return {"pairs": len(x), "first": list(x[0])}
        return {"items": len(x), "first": _describe_input(x[0]) if x else None}
    size = getattr(x, "size", None)
    if hasattr(x, "mode") and isinstance(size, tuple):
        return f"<bilde {size[0]}×{size[1]}>"
    return type(x).__name__


def _describe_output(y):
    shape = list(getattr(y, "shape", []))
    out = {"shape": shape}
    if hasattr(y, "tolist"):
        flat = y.tolist()
        out["values"] = flat if len(shape) <= 1 else flat[0]
        if len(shape) == 2:
            out["note"] = "viser første rad"
    return out


class _TracedModel:
    """Tynn innpakning som delegerer alt til modellen, men tidsmåler `method`."""

    def __init__(self, model, name: str, method: str) -> None:
        self._model = model
        self._name = name
        self._method = method

    def __getattr__(self, attr):
        return getattr(self._model, attr)

    def _call(self, *args, **kwargs):
        fn = getattr(self._model, self._method)
        trace = current()
        if trace is None:
            return fn(*args, **kwargs)
        request = {"model": self._name, "input": _describe_input(args[0] if args else kwargs.get("sentences"))}
        options = {k: v for k, v in kwargs.items() if isinstance(v, (bool, int, float, str))}
        if options:
            request["options"] = options
        s = trace.open("model", f"{self._name}.{self._method}()", request)
        try:
            result = fn(*args, **kwargs)
        except Exception as e:
            trace.close(s, error=e)
            raise
        trace.close(s, response=_describe_output(result), model=self._name)
        return result

    def encode(self, *args, **kwargs):
        if self._method != "encode":
            return self._model.encode(*args, **kwargs)
        return self._call(*args, **kwargs)

    def predict(self, *args, **kwargs):
        if self._method != "predict":
            return self._model.predict(*args, **kwargs)
        return self._call(*args, **kwargs)


@lru_cache(maxsize=None)
def sentence_model(name: str) -> SentenceTransformer:
    # Skjer bare første gang modellen brukes i en prosess (lru_cache)
    with span(f"Laster {name}", "load", {"model": name}):
        model = SentenceTransformer(name)
    return _TracedModel(model, name, "encode")  # type: ignore[return-value]


@lru_cache(maxsize=None)
def cross_encoder(name: str) -> CrossEncoder:
    with span(f"Laster {name}", "load", {"model": name}):
        model = CrossEncoder(name)
    return _TracedModel(model, name, "predict")  # type: ignore[return-value]
