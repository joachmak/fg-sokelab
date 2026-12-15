import { NextResponse } from "next/server";
import { K, scoreSubmission } from "@/lib/evaluation";
import { addSubmission, isOpen, loadQrels } from "@/lib/store";

export const dynamic = "force-dynamic";

const bad = (detail: string, status = 400) => NextResponse.json({ detail }, { status });

export async function POST(req: Request) {
  if (!(await isOpen())) return bad("Testsettet er ikke åpnet ennå", 403);

  let body: { team?: unknown; mode?: unknown; results?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("Ugyldig JSON");
  }

  const team = typeof body.team === "string" ? body.team.trim() : "";
  if (team.length < 1 || team.length > 40) return bad("Lagnavnet må være mellom 1 og 40 tegn");
  const mode = body.mode === "solution" ? "solution" : "participant";

  if (!body.results || typeof body.results !== "object" || Array.isArray(body.results)) {
    return bad("«results» må være et objekt { spørsmåls-id: [treff, …] }");
  }
  const qrels = loadQrels();
  const known = new Set(qrels.queries.map((q) => q.id));
  const results: Record<string, unknown[]> = {};
  for (const [qid, hits] of Object.entries(body.results as Record<string, unknown>)) {
    if (!known.has(qid)) return bad(`Ukjent spørsmåls-id: ${qid}`);
    if (!Array.isArray(hits)) return bad(`Treffene for ${qid} må være en liste`);
    results[qid] = hits.slice(0, K);
  }

  const { summary, queries } = scoreSubmission(qrels, results);
  await addSubmission({ team, mode, at: new Date().toISOString(), summary });

  return NextResponse.json({
    name: qrels.name,
    team,
    mode,
    summary,
    // Bare score per spørsmål – fasiten forblir hemmelig
    queries: queries.map(({ id, query, ...m }) => ({ id, query, "ndcg@10": m["ndcg@10"] })),
  });
}
