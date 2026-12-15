"""Laster ned modeller ved bygging av Docker-imaget (kjøres ikke under møtet)."""

from sentence_transformers import CrossEncoder, SentenceTransformer

PRELOADED_MODELS = [
    # Tekst-embeddings (engelsk, 384 dimensjoner, rask på CPU)
    "sentence-transformers/all-MiniLM-L6-v2",
    # Tekst-embeddings (engelsk, 384 dimensjoner, trent spesifikt for søk – les modellkortet om query-instruks)
    "BAAI/bge-small-en-v1.5",
    # Multimodal: bilder og tekst i samme vektorrom (512 dimensjoner)
    "sentence-transformers/clip-ViT-B-32",
]

PRELOADED_CROSS_ENCODERS = [
    # Reranking (bonusoppgave)
    "cross-encoder/ms-marco-MiniLM-L-6-v2",
]

for name in PRELOADED_MODELS:
    print(f"Laster ned {name} ...")
    SentenceTransformer(name)

for name in PRELOADED_CROSS_ENCODERS:
    print(f"Laster ned {name} ...")
    CrossEncoder(name)
