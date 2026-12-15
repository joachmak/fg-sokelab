import type { Submission } from "./store";

// Mock-data for å se hvordan leaderboardet ser ut med mange innsendinger: `npm run dev:mock`.
// Genereres deterministisk, så siden ser lik ut hver gang.

const TEAMS: [team: string, best: number, attempts: number][] = [
  ["BM25-bandittene", 0.742, 7],
  ["Vektorvennene", 0.718, 5],
  ["Rerank & Roll", 0.693, 9],
  ["Team OCR", 0.655, 4],
  ["Chunky Monkeys", 0.631, 6],
  ["De som glemte å reindeksere", 0.588, 11],
  ["Hybride Hyener", 0.547, 3],
  ["Søk og du skal finne", 0.512, 5],
  ["Embedding-entusiastene", 0.468, 2],
  ["Grep -r", 0.401, 3],
  ["Lucene i sky", 0.322, 1],
  ["Vi har ikke startet enda", 0.0, 1],
];

// Enkel deterministisk pseudotilfeldighet
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

function summary(ndcg: number, r: () => number) {
  return {
    "ndcg@10": ndcg,
    "mrr@10": clamp(ndcg + 0.05 + r() * 0.08),
    "recall@5": clamp(ndcg - 0.04 + r() * 0.1),
    "recall@10": clamp(ndcg + 0.06 + r() * 0.12),
  };
}

export function mockSubmissions(): Submission[] {
  const r = rng(42);
  const start = new Date();
  start.setHours(start.getHours() - 2, 0, 0, 0);
  const out: Submission[] = [];

  TEAMS.forEach(([team, best, attempts]) => {
    // Scoren klatrer jevnt opp mot den beste, med litt støy
    for (let i = 0; i < attempts; i++) {
      const progress = attempts === 1 ? 1 : i / (attempts - 1);
      const ndcg = i === attempts - 1 ? best : clamp(best * (0.4 + 0.55 * progress) - r() * 0.05);
      const at = new Date(start.getTime() + (progress * 100 + r() * 15) * 60_000);
      out.push({ team, mode: "participant", at: at.toISOString(), summary: summary(ndcg, r) });
    }
  });

  out.push({
    team: "Fasilitator",
    mode: "solution",
    at: new Date(start.getTime() + 5 * 60_000).toISOString(),
    summary: summary(0.771, r),
  });

  return out.sort((a, b) => a.at.localeCompare(b.at));
}
