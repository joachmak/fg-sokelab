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

import re
import unicodedata

import pymupdf
from opensearchpy import helpers
from opensearchpy import OpenSearch

from sokemotor.felles import INDEX_NAME  # noqa: F401

NOISE = re.compile(r"^(Online edition \(c\)|2009 Cambridge UP|DRAFT!.*)$")


def setup_index(client: OpenSearch) -> None:
    if client.indices.exists(index=INDEX_NAME):
        client.indices.delete(index=INDEX_NAME)
    client.indices.create(
        index=INDEX_NAME,
        body={
            "mappings": {
                "properties": {
                    "filename": {"type": "keyword"},
                    "page": {"type": "integer"},
                    "text": {"type": "text"},
                }
            }
        },
    )


def clean(raw):
    text = unicodedata.normalize("NFKC", raw)
    lines = [
        l.strip() for l in text.splitlines() if l.strip() and not NOISE.match(l.strip())
    ]
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", "\n".join(lines))
    return re.sub(r"\s+", " ", text)


def process_pdf(client, filename, pdf_bytes):
    pdf = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    actions = [
        {
            "_index": INDEX_NAME,
            "_id": f"{filename}-{no}",
            "_source": {
                "filename": filename,
                "page": no,
                "text": clean(page.get_text()),
            },
        }
        for no, page in enumerate(pdf, start=1)
    ]
    helpers.bulk(client, actions)
