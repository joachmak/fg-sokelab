import { NextResponse } from "next/server";
import { isOpen, listSubmissions, type Submission } from "@/lib/store";

export const dynamic = "force-dynamic";

export type Attempt = Pick<Submission, "at" | "summary">;
export type Row = Submission & { submissions: number; history: Attempt[] };

export async function GET() {
  const [open, all] = await Promise.all([isOpen(), listSubmissions()]);

  // Beste innsending per lag (og modus – løsningsforslaget skal ikke blande seg med deltakerne),
  // pluss alle forsøkene i tidsrekkefølge til grafen
  const best = new Map<string, Row>();
  for (const s of all) {
    const key = `${s.mode}:${s.team.toLowerCase()}`;
    const prev = best.get(key);
    const history = [...(prev?.history ?? []), { at: s.at, summary: s.summary }];
    if (!prev || s.summary["ndcg@10"] > prev.summary["ndcg@10"]) {
      best.set(key, { ...s, submissions: history.length, history });
    } else {
      prev.submissions = history.length;
      prev.history = history;
    }
  }
  const rows = [...best.values()].sort((a, b) => b.summary["ndcg@10"] - a.summary["ndcg@10"]);
  for (const r of rows) r.history.sort((a, b) => a.at.localeCompare(b.at));

  return NextResponse.json({
    open,
    teams: rows.filter((r) => r.mode !== "solution"),
    solution: rows.filter((r) => r.mode === "solution"),
  });
}
