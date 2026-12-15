// Port av backend/api/evaluation.py i «5 - PDF-søk». Hold dem like, ellers vil
// scoren på leaderboardet avvike fra det gruppene ser lokalt.

export const K = 10;

export type Qrels = {
  name: string;
  filename: string;
  queries: { id: string; query: string; relevant: Record<string, number> }[];
};

export type Hit = { filename?: unknown; page?: unknown };

export const METRIC_KEYS = ["ndcg@10", "mrr@10", "recall@5", "recall@10"] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];
export type Summary = Record<MetricKey, number>;

const dcg = (gains: number[]) => gains.reduce((sum, g, i) => sum + (2 ** g - 1) / Math.log2(i + 2), 0);

/** Sidenummeret til et treff, eller null hvis treffet er fra en annen fil eller ugyldig. */
function pageOf(hit: unknown, filename: string): number | null {
  if (!hit || typeof hit !== "object" || (hit as Hit).filename !== filename) return null;
  const page = (hit as Hit).page;
  if (typeof page === "number" && Number.isFinite(page)) return Math.trunc(page);
  if (typeof page === "string" && /^\s*[-+]?\d+\s*$/.test(page)) return parseInt(page, 10);
  return null;
}

export function evaluateQuery(results: unknown[], filename: string, relevant: Map<number, number>) {
  const rankedPages = results.slice(0, K).map((hit) => pageOf(hit, filename));

  const seen = new Set<number>();
  const gains: number[] = [];
  let duplicates = 0;
  for (const page of rankedPages) {
    if (page !== null && seen.has(page)) {
      duplicates += 1;
      gains.push(0);
      continue;
    }
    if (page !== null) seen.add(page);
    gains.push(page !== null ? relevant.get(page) ?? 0 : 0);
  }

  const ideal = [...relevant.values()].sort((a, b) => b - a).slice(0, K);
  const ndcg = ideal.length ? dcg(gains) / dcg(ideal) : 0;

  const first = gains.findIndex((g) => g > 0);
  const rr = first >= 0 ? 1 / (first + 1) : 0;

  const recallAt = (n: number) => {
    const found = new Set(rankedPages.slice(0, n).filter((p): p is number => p !== null && (relevant.get(p) ?? 0) > 0));
    return relevant.size ? found.size / relevant.size : 0;
  };

  return {
    "ndcg@10": ndcg,
    "mrr@10": rr,
    "recall@5": recallAt(5),
    "recall@10": recallAt(10),
    returned_pages: rankedPages,
    duplicates,
  };
}

export function scoreSubmission(qrels: Qrels, results: Record<string, unknown[]>) {
  const filename = qrels.filename || "iir.pdf";
  const rows = qrels.queries.map((q) => {
    const relevant = new Map(Object.entries(q.relevant).map(([p, g]) => [parseInt(p, 10), Number(g)]));
    const hits = Array.isArray(results[q.id]) ? results[q.id] : [];
    return { id: q.id, query: q.query, ...evaluateQuery(hits, filename, relevant) };
  });
  const mean = (key: MetricKey) => (rows.length ? rows.reduce((s, r) => s + r[key], 0) / rows.length : 0);
  const summary = Object.fromEntries(METRIC_KEYS.map((k) => [k, mean(k)])) as Summary;
  return { summary, queries: rows };
}
