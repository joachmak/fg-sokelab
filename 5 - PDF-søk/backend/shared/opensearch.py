"""Ferdig: OpenSearch-klient som deles av indekseringsmodulen og søke-API-et."""

import time

from opensearchpy import OpenSearch

from shared.config import OPENSEARCH_URL
from shared.tracing import TracingTransport


def create_client() -> OpenSearch:
    # TracingTransport logger kallene når et søk kjøres fra «Under panseret».
    # Ellers oppfører klienten seg helt som en vanlig opensearch-py-klient.
    return OpenSearch(hosts=[OPENSEARCH_URL], timeout=120, transport_class=TracingTransport)


def wait_for_opensearch(client: OpenSearch) -> None:
    while True:
        try:
            if client.cluster.health()["status"] in ("yellow", "green"):
                return
        except Exception:
            print("Venter på OpenSearch ...", flush=True)
            time.sleep(3)
