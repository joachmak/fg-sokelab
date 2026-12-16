"""Søkemodulen – HER skal dere skrive kode.

Søke-API-et (api/main.py) kaller `search()` både når noen søker i frontend og når
evalueringen kjører.

Kontrakt – `search()` skal returnere en liste med opptil `k` treff, sortert med
det mest relevante først. Hvert treff er en dict med:

    {
        "filename": "iir.pdf",   # hvilken PDF treffet er fra
        "page": 117,             # sidenummer i PDF-en, 1-basert (som i PDF-leseren)
        "score": 12.3,           # relevansscore (vises bare i frontend)
        "snippet": "...",        # valgfritt: tekstutdrag som vises i frontend
    }

Evalueringen ser på hvilke (filename, page) som kommer i hvilken rekkefølge.
Samme side bør bare forekomme én gang – duplikater gir ikke ekstra poeng, men
skyver andre treff nedover.

Tips:
    - `client` er en opensearch-py-klient: https://docs.opensearch.org/latest/clients/python-low-level/
    - Lagre filen, så laster API-et inn koden på nytt automatisk.
"""

from opensearchpy import OpenSearch

from sokemotor.felles import INDEX_NAME


def search(client: OpenSearch, query: str, k: int = 10) -> list[dict]:
    response = client.search(
        index=INDEX_NAME,
        body={
            "size": k,
            "query": {"match": {"text": query}},
        },
    )
    return [
        {
            "filename": hit["_source"]["filename"],
            "page": hit["_source"]["page"],
            "score": hit["_score"],
            "snippet": hit["_source"]["text"][:300],
        }
        for hit in response["hits"]["hits"]
    ]
