"""Felles for indeksering og søk – HER kan dere også skrive kode.

Både `indeksering.py` og `sok.py` importerer herfra. Legg ting som MÅ være like
begge steder her, så de ikke kommer ut av takt.
"""

import re

INDEX_NAME = "iir"

# Feltnavn i indeksen
FIELD_FILENAME = "filename"
FIELD_PAGE = "page"
FIELD_TEXT = "text"


def clean_text(text: str) -> str:
    """Slår sammen orddeling over linjeskift ("retrie-\\nval" -> "retrieval") og normaliserer whitespace."""
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    return re.sub(r"\s+", " ", text).strip()
