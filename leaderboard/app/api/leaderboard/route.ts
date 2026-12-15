import { NextResponse } from "next/server";
import { isOpen, listSubmissions, type Submission } from "@/lib/store";

export const dynamic = "force-dynamic";

export type Row = Submission & { submissions: number };

export async function GET() {
  const [open, all] = await Promise.all([isOpen(), listSubmissions()]);

  // Beste innsending per lag (og modus – løsningsforslaget skal ikke blande seg med deltakerne)
  const best = new Map<string, Row>();
  for (const s of all) {
    const key = `${s.mode}:${s.team.toLowerCase()}`;
    const prev = best.get(key);
    const count = (prev?.submissions ?? 0) + 1;
    if (!prev || s.summary["ndcg@10"] > prev.summary["ndcg@10"]) best.set(key, { ...s, submissions: count });
    else prev.submissions = count;
  }
  const rows = [...best.values()].sort((a, b) => b.summary["ndcg@10"] - a.summary["ndcg@10"]);

  return NextResponse.json({
    open,
    teams: rows.filter((r) => r.mode !== "solution"),
    solution: rows.filter((r) => r.mode === "solution"),
  });
}
