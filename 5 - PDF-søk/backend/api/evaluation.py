"""Ferdig: evaluering av søket mot en fasit (qrels).

Fasitformat (JSON):

    {
      "name": "dev",
      "filename": "iir.pdf",
      "queries": [
        {"id": "d01", "query": "...", "relevant": {"117": 2, "118": 1}},
        ...
      ]
    }

`relevant` mapper sidenummer (1-basert) til relevansgrad:
    2 = siden svarer direkte på spørsmålet
    1 = siden er delvis relevant

Metrikker (gjennomsnitt over alle spørsmål):
    nDCG@10   – hovedscore. Belønner at de mest relevante sidene kommer høyt.
    MRR@10    – 1 / plasseringen til første relevante treff.
    Recall@5  – andelen av de relevante sidene som er blant de 5 første treffene.
    Recall@10 – det samme for de 10 første.
"""

import math
import time

K = 10


def _dcg(gains: list[float]) -> float:
    return sum((2**g - 1) / math.log2(i + 2) for i, g in enumerate(gains))


def _page_of(hit, filename: str) -> int | None:
    """Sidenummeret til et treff, eller None hvis treffet er fra en annen fil eller ugyldig."""
    if not isinstance(hit, dict) or hit.get("filename") != filename:
        return None
    try:
        return int(hit["page"])
    except (KeyError, TypeError, ValueError):
        return None


def evaluate_query(results: list[dict], filename: str, relevant: dict[int, int]) -> dict:
    ranked_pages: list[int | None] = [_page_of(hit, filename) for hit in results[:K]]

    seen: set[int] = set()
    gains: list[float] = []
    duplicates = 0
    for page in ranked_pages:
        if page is not None and page in seen:
            duplicates += 1
            gains.append(0)
            continue
        if page is not None:
            seen.add(page)
        gains.append(relevant.get(page, 0) if page is not None else 0)

    ideal = sorted(relevant.values(), reverse=True)[:K]
    ndcg = _dcg(gains) / _dcg(ideal) if ideal else 0.0

    rr = 0.0
    for i, g in enumerate(gains):
        if g > 0:
            rr = 1 / (i + 1)
            break

    def recall_at(n: int) -> float:
        found = {p for p in ranked_pages[:n] if p is not None and relevant.get(p, 0) > 0}
        return len(found) / len(relevant) if relevant else 0.0

    return {
        "ndcg@10": ndcg,
        "mrr@10": rr,
        "recall@5": recall_at(5),
        "recall@10": recall_at(10),
        "returned_pages": ranked_pages,
        "duplicates": duplicates,
    }


def run_evaluation(qrels: dict, search_fn) -> dict:
    filename = qrels.get("filename", "iir.pdf")
    rows = []
    other_filenames: set[str] = set()
    any_matching_hit = False
    started = time.time()
    for q in qrels["queries"]:
        relevant = {int(p): int(g) for p, g in q["relevant"].items()}
        error = None
        try:
            results = search_fn(q["query"], K)
        except NotImplementedError as e:
            error = str(e)
            results = []
        except Exception as e:  # noqa: BLE001
            error = f"{type(e).__name__}: {e}"
            results = []
        invalid = 0
        for hit in results[:K]:
            if not isinstance(hit, dict):
                invalid += 1
                continue
            if hit.get("filename") == filename:
                any_matching_hit = True
                if _page_of(hit, filename) is None:
                    invalid += 1
            elif hit.get("filename") is not None:
                other_filenames.add(str(hit.get("filename")))
            else:
                invalid += 1
        if invalid and error is None:
            error = (
                f"{invalid} treff mangler gyldig «filename»/«page» – "
                "hvert treff må være en dict med f.eks. {\"filename\": \"iir.pdf\", \"page\": 117}"
            )
        metrics = evaluate_query(results, filename, relevant)
        rows.append({
            "id": q["id"],
            "query": q["query"],
            "relevant": relevant,
            "error": error,
            **metrics,
        })

    def mean(key: str) -> float:
        return sum(r[key] for r in rows) / len(rows) if rows else 0.0

    warning = None
    if not any_matching_hit and other_filenames:
        others = ", ".join(sorted(other_filenames)[:3])
        warning = (
            f"Fasiten gjelder «{filename}», men alle treffene kom fra {others}. "
            f"Last opp PDF-en med filnavnet «{filename}» (og reindekser)."
        )

    return {
        "name": qrels.get("name", "ukjent"),
        "warning": warning,
        "num_queries": len(rows),
        "seconds": round(time.time() - started, 2),
        "summary": {key: mean(key) for key in ["ndcg@10", "mrr@10", "recall@5", "recall@10"]},
        "queries": rows,
    }
