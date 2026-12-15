import { NextResponse } from "next/server";
import { isOpen, loadQrels } from "@/lib/store";

export const dynamic = "force-dynamic";

// Bare spørsmålene – aldri `relevant`.
export async function GET() {
  if (!(await isOpen())) {
    return NextResponse.json(
      { detail: "Testsettet er ikke åpnet enda" },
      { status: 403 },
    );
  }
  const qrels = loadQrels();
  return NextResponse.json({
    name: qrels.name,
    filename: qrels.filename,
    queries: qrels.queries.map(({ id, query }) => ({ id, query })),
  });
}
