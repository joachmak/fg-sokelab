"""Indekseringsmodulen – HER skal dere skrive kode.

Workeren (indexer/worker.py) kaller funksjonene i denne filen:

    setup_index(client)
        Kalles før en full (re)indeksering: første gang en PDF lastes opp, og hver
        gang noen trykker «Reindekser» i frontend. Her bør dere slette en eventuell
        gammel indeks og opprette den på nytt med mappingen dere ønsker – og
        eventuelt ingest pipelines e.l.

    process_pdf(client, filename, pdf_bytes)
        Kalles én gang for hver PDF som skal indekseres. Her skal PDF-en gjøres om
        til dokumenter i OpenSearch.

Tips:
    - `client` er en opensearch-py-klient: https://docs.opensearch.org/latest/clients/python-low-level/
    - Konstanter og hjelpefunksjoner som også søket trenger (indeksnavn, modellnavn,
      tekstrensing …) legger dere i `felles.py`, så de alltid er like begge steder.
    - `shared.models` har ferdige hjelpere for å laste embedding-modeller.
    - Søke-API-et må kunne si hvilken fil og hvilken side (1-basert) et treff
      kommer fra. Sørg for at den informasjonen blir med inn i indeksen!
    - Lagre filen, og trykk «Reindekser» i frontend for å kjøre koden på nytt.
      Følg med i loggen: `docker compose logs -f indexer`
"""

from opensearchpy import OpenSearch

from sokemotor.felles import INDEX_NAME  # noqa: F401


def setup_index(client: OpenSearch) -> None:
    raise NotImplementedError(
        "setup_index() er ikke implementert enda – se Oppgave 1 og 2 i OPPGAVER.md"
    )


def process_pdf(client: OpenSearch, filename: str, pdf_bytes: bytes) -> None:
    raise NotImplementedError(
        "process_pdf() er ikke implementert enda – se Oppgave 1 og 2 i OPPGAVER.md"
    )
