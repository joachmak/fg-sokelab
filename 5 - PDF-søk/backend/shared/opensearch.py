"""Ferdig: OpenSearch-klient som deles av indekseringsmodulen og søke-API-et."""

import time

from opensearchpy import OpenSearch

from shared.config import OPENSEARCH_URL


def create_client() -> OpenSearch:
    return OpenSearch(hosts=[OPENSEARCH_URL], timeout=120)


def wait_for_opensearch(client: OpenSearch) -> None:
    while True:
        try:
            if client.cluster.health()["status"] in ("yellow", "green"):
                return
        except Exception:
            print("Venter på OpenSearch ...", flush=True)
            time.sleep(3)
