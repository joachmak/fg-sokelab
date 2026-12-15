"""Ferdig: indekseringsmodulens synk-løkke.

Workeren spør applikasjonsdatabasen jevnlig om det finnes PDF-er som ikke er
indeksert, og kaller `process_pdf()` i sokemotor/indeksering.py for hver av dem.

- Hvis ingen dokumenter er indeksert fra før (første opplasting, eller etter at
  noen har trykket «Reindekser» i frontend), kalles `setup_index()` først.
- Workeren starter automatisk på nytt når dere lagrer en .py-fil, men den
  indekserer IKKE på nytt av seg selv. Trykk «Reindekser» i frontend for det.

Dere trenger ikke å endre denne filen.
"""

import os
import time
import traceback

from shared import db, solution
from shared.opensearch import create_client, wait_for_opensearch

from sokemotor import indeksering as pipeline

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
        db.mark_indexing(doc["id"])
        try:
            pipeline.process_pdf(client, doc["filename"], db.get_content(doc["id"]))
        except NotImplementedError as e:
            db.unmark_indexing(doc["id"])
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


def sync_solution(client) -> None:
    """Som sync_once, men for løsningsforslaget (bare når bryteren i frontend er på).

    Løsningsforslaget indekserer til en egen indeks, og holder rede på hva som er
    indeksert i egne kolonner, så deltakernes indeks aldri blir rørt.
    """
    if db.get_mode() != "solution" or not solution.available():
        return
    if db.solution_counts()["indexed"] and not client.indices.exists(index=solution.SOLUTION_INDEX):
        log("[løsning] Indeksen mangler – bygger den på nytt")
        db.reset_solution_index()
    pending = db.solution_pending()
    if not pending:
        return

    pipeline_module = solution.load("indeksering")
    if db.solution_counts()["indexed"] == 0:
        log(f"[løsning] Kjører setup_index() for indeksen «{solution.SOLUTION_INDEX}»")
        pipeline_module.setup_index(client)

    for doc in pending:
        if db.get_mode() != "solution":
            return
        log(f"[løsning] Indekserer {doc['filename']} (id={doc['id']}) ...")
        started = time.time()
        db.mark_indexing(doc["id"], solution=True)
        try:
            pipeline_module.process_pdf(client, doc["filename"], db.get_content(doc["id"]))
        except Exception:
            error = traceback.format_exc()
            log(f"[løsning] ❌ Indeksering av {doc['filename']} feilet:\n{error}")
            db.mark_solution_failed(doc["id"], error)
            continue
        db.mark_solution_indexed(doc["id"])
        log(f"[løsning] ✅ {doc['filename']} indeksert på {time.time() - started:.1f} s")


def main() -> None:
    client = create_client()
    wait_for_opensearch(client)
    db.ensure_schema()
    # Workeren startes på nytt når en .py-fil lagres – en indeksering som pågikk da, ble avbrutt
    db.mark_indexing(None)
    db.mark_indexing(None, solution=True)
    log(f"Klar. Sjekker etter nye PDF-er hvert {POLL_INTERVAL_SECONDS}. sekund.")
    warned: set[str] = set()
    while True:
        try:
            sync_once(client, warned)
        except Exception:
            log(f"Uventet feil i synk-løkken:\n{traceback.format_exc()}")
        try:
            sync_solution(client)
        except Exception:
            log(f"[løsning] Uventet feil:\n{traceback.format_exc()}")
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
