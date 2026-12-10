import { NextRequest, NextResponse } from "next/server";
const B = process.env.BACKEND_URL ?? "http://localhost:8000";
export async function POST(req: NextRequest) {
  const path = req.nextUrl.pathname.replace("/api/", "api/");
  const body = await req.json();
  const res = await fetch(`${B}/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return NextResponse.json(await res.json(), { status: res.status });
}
export async function GET(req: NextRequest) {
  const path = req.nextUrl.pathname.replace("/api/", "api/");
  const res = await fetch(`${B}/${path}`);
  return NextResponse.json(await res.json(), { status: res.status });
}
