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
"""

from functools import lru_cache

from sentence_transformers import CrossEncoder, SentenceTransformer


@lru_cache(maxsize=None)
def sentence_model(name: str) -> SentenceTransformer:
    return SentenceTransformer(name)


@lru_cache(maxsize=None)
def cross_encoder(name: str) -> CrossEncoder:
    return CrossEncoder(name)
