import { NextRequest, NextResponse } from "next/server";
const B = process.env.BACKEND_URL ?? "http://localhost:8000";
export async function POST(req: NextRequest) {
  const body = await req.json();
  const res = await fetch(`${B}/api/prenatal/exames-indicados`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return NextResponse.json(await res.json(), { status: res.status });
}
