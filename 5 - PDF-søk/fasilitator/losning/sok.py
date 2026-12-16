"""Løsningsforslag: søkemodulen.

Hybridsøk med Reciprocal Rank Fusion (RRF) av tre rangeringer:
  - BM25 over tekst-chunks
  - kNN over tekst-embeddings (bge-small)
  - kNN over CLIP-embeddings av bilder (multimodalt)
Deretter slår vi sammen chunks til sider (maxP: siden får beste chunk-score).

RRF i Python er lett å forstå og justere. Alternativet er OpenSearch sin
`hybrid`-query med en search pipeline (normalization-processor / score-ranker-processor).
"""

from collections import defaultdict

from opensearchpy import OpenSearch

INDEX_NAME = "iir-losning"  # overstyres uansett av shared/solution.py
from shared.models import sentence_model

TEXT_MODEL = "BAAI/bge-small-en-v1.5"
IMAGE_MODEL = "sentence-transformers/clip-ViT-B-32"
QUERY_INSTRUCTION = "Represent this sentence for searching relevant passages: "
CANDIDATES = 50
RRF_K = 60
WEIGHTS = {"bm25": 1.0, "dense": 1.0, "image": 0.5}


def _hits(client, body):
    return client.search(index=INDEX_NAME, body=body)["hits"]["hits"]


def search(client: OpenSearch, query: str, k: int = 10) -> list[dict]:
    source = ["filename", "page", "text", "type"]
    text_vec = sentence_model(TEXT_MODEL).encode(QUERY_INSTRUCTION + query, normalize_embeddings=True)
    image_vec = sentence_model(IMAGE_MODEL).encode(query, normalize_embeddings=True)

    rankings = {
        "bm25": _hits(client, {"size": CANDIDATES, "_source": source,
                               "query": {"bool": {"must": {"match": {"text": query}},
                                                  "filter": {"term": {"type": "text"}}}}}),
        "dense": _hits(client, {"size": CANDIDATES, "_source": source,
                                "query": {"knn": {"text_vector": {"vector": text_vec.tolist(), "k": CANDIDATES}}}}),
        "image": _hits(client, {"size": 10, "_source": source,
                                "query": {"knn": {"image_vector": {"vector": image_vec.tolist(), "k": 10}}}}),
    }

    # maxP per rangering: hver side får plasseringen til sin beste chunk
    page_scores: dict[tuple, float] = defaultdict(float)
    snippets: dict[tuple, str] = {}
    for name, hits in rankings.items():
        seen_pages = []
        for hit in hits:
            key = (hit["_source"]["filename"], hit["_source"]["page"])
            if key in seen_pages:
                continue
            seen_pages.append(key)
            page_scores[key] += WEIGHTS[name] / (RRF_K + len(seen_pages))
            if hit["_source"].get("type") == "text":
                snippets.setdefault(key, hit["_source"]["text"])

    ranked = sorted(page_scores.items(), key=lambda kv: kv[1], reverse=True)[:k]
    return [
        {"filename": f, "page": p, "score": score, "snippet": snippets.get((f, p), "")[:400]}
        for (f, p), score in ranked
    ]
