"""Ferdig: indekseringsmodulens synk-løkke.

Workeren spør applikasjonsdatabasen jevnlig om det finnes PDF-er som ikke er
indeksert, og kaller `process_pdf()` i pipeline.py for hver av dem.

- Hvis ingen dokumenter er indeksert fra før (første opplasting, eller etter at
  noen har trykket «Reindekser» i frontend), kalles `setup_index()` først.
- Workeren starter automatisk på nytt når dere lagrer en .py-fil, men den
  indekserer IKKE på nytt av seg selv. Trykk «Reindekser» i frontend for det.

Dere trenger ikke å endre denne filen.
"""

import os
import time
import traceback

from shared import db
from shared.opensearch import create_client, wait_for_opensearch

from indexer import pipeline

POLL_INTERVAL_SECONDS = int(os.getenv("POLL_INTERVAL_SECONDS", "15"))


def log(message: str) -> None:
    print(f"[indexer] {message}", flush=True)


def sync_once(client, warned: set[str]) -> None:
    pending = db.pending_documents()
    if not pending:
        return

    if db.indexed_count() == 0:
        if "setup_index" not in warned:
            log("Ingen dokumenter er indeksert enda – kjører setup_index()")
        try:
            pipeline.setup_index(client)
        except NotImplementedError as e:
            if "setup_index" not in warned:
                log(f"⚠️  {e}")
                warned.add("setup_index")
            return

    for doc in pending:
        log(f"Indekserer {doc['filename']} (id={doc['id']}) ...")
        started = time.time()
        try:
            pipeline.process_pdf(client, doc["filename"], db.get_content(doc["id"]))
        except NotImplementedError as e:
            if "process_pdf" not in warned:
                log(f"⚠️  {e}")
                warned.add("process_pdf")
            return
        except Exception:
            error = traceback.format_exc()
            log(f"❌ Indeksering av {doc['filename']} feilet:\n{error}")
            db.mark_failed(doc["id"], error)
            continue
        db.mark_indexed(doc["id"])
        log(f"✅ {doc['filename']} indeksert på {time.time() - started:.1f} s")


def main() -> None:
    client = create_client()
    wait_for_opensearch(client)
    log(f"Klar. Sjekker etter nye PDF-er hvert {POLL_INTERVAL_SECONDS}. sekund.")
    warned: set[str] = set()
    while True:
        try:
            sync_once(client, warned)
        except Exception:
            log(f"Uventet feil i synk-løkken:\n{traceback.format_exc()}")
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
