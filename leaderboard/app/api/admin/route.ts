import { NextResponse } from "next/server";
import { isOpen, resetSubmissions, setOpen } from "@/lib/store";

export const dynamic = "force-dynamic";

// curl -X POST $URL/api/admin -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"open":true}'
export async function POST(req: Request) {
  const token = process.env.ADMIN_TOKEN;
  if (!token || req.headers.get("authorization") !== `Bearer ${token}`) {
    return NextResponse.json({ detail: "Ikke autorisert" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  if (typeof body.open === "boolean") await setOpen(body.open);
  if (body.reset === true) await resetSubmissions();
  return NextResponse.json({ open: await isOpen() });
}
