"""Felles konfigurasjon for indekseringsmodulen og søke-API-et."""

import os

OPENSEARCH_URL = os.getenv("OPENSEARCH_URL", "http://localhost:9200")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://sokelab:sokelab@localhost:5432/sokelab")

# Navnet på indeksen dere lager. Bruk gjerne denne konstanten både i
# indexer/pipeline.py og api/search.py, så de alltid snakker om samme indeks.
INDEX_NAME = "iir"
