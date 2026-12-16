"""Indekseringsmodulen: én OpenSearch-dokument per PDF-side, søkbart med BM25."""

import fitz  # PyMuPDF
from opensearchpy import OpenSearch, helpers

from sokemotor.felles import FIELD_FILENAME, FIELD_PAGE, FIELD_TEXT, INDEX_NAME, clean_text


def setup_index(client: OpenSearch) -> None:
    if client.indices.exists(index=INDEX_NAME):
        client.indices.delete(index=INDEX_NAME)
    client.indices.create(
        index=INDEX_NAME,
        body={
            "mappings": {
                "properties": {
                    FIELD_FILENAME: {"type": "keyword"},
                    FIELD_PAGE: {"type": "integer"},
                    # Engelsk analyzer: lowercasing, stoppord og stemming (indexing -> index)
                    FIELD_TEXT: {"type": "text", "analyzer": "english"},
                }
            }
        },
    )


def process_pdf(client: OpenSearch, filename: str, pdf_bytes: bytes) -> None:
    actions = []
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        for i, page in enumerate(doc):
            text = clean_text(page.get_text())
            if not text:
                continue  # f.eks. skannede sider uten tekstlag
            actions.append(
                {
                    "_index": INDEX_NAME,
                    "_id": f"{filename}:{i + 1}",
                    "_source": {FIELD_FILENAME: filename, FIELD_PAGE: i + 1, FIELD_TEXT: text},
                }
            )
    helpers.bulk(client, actions)
    client.indices.refresh(index=INDEX_NAME)
    print(f"Indekserte {len(actions)} sider fra {filename}")
