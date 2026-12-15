"""Søkemodulen – HER skal dere skrive kode.

Søke-API-et (main.py) kaller `search()` både når noen søker i frontend og når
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

from shared.config import INDEX_NAME  # noqa: F401


def search(client: OpenSearch, query: str, k: int = 10) -> list[dict]:
    raise NotImplementedError(
        "search() er ikke implementert enda – se Oppgave 2 i OPPGAVER.md"
    )
