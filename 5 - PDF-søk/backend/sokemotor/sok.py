"""Søkemodulen: BM25-søk over sider. Kontrakt: se README.md."""

from opensearchpy import OpenSearch

from sokemotor.felles import FIELD_FILENAME, FIELD_PAGE, FIELD_TEXT, INDEX_NAME


def search(client: OpenSearch, query: str, k: int = 10) -> list[dict]:
    response = client.search(
        index=INDEX_NAME,
        body={
            "size": k,
            "query": {"match": {FIELD_TEXT: query}},
            "highlight": {"fields": {FIELD_TEXT: {"fragment_size": 200, "number_of_fragments": 1}}},
        },
    )
    hits = []
    for hit in response["hits"]["hits"]:
        src = hit["_source"]
        snippet = hit.get("highlight", {}).get(FIELD_TEXT, [src[FIELD_TEXT][:200]])[0]
        hits.append(
            {
                "filename": src[FIELD_FILENAME],
                "page": src[FIELD_PAGE],
                "score": hit["_score"],
                "snippet": snippet,
            }
        )
    return hits
