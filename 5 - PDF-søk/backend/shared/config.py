"""Felles konfigurasjon for indekseringsmodulen og søke-API-et."""

import os

OPENSEARCH_URL = os.getenv("OPENSEARCH_URL", "http://localhost:9200")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://sokelab:sokelab@localhost:5432/sokelab")

# Indeksnavnet og annet som er felles for indeksering og søk ligger i
# sokemotor/felles.py, sammen med resten av koden dere skriver.
