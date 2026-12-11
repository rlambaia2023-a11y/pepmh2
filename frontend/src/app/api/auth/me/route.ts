import { NextRequest, NextResponse } from "next/server";
const B = process.env.BACKEND_URL ?? "http://localhost:8000";
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const res = await fetch(`${B}/api/auth/me`, { headers: { Authorization: auth } });
  return NextResponse.json(await res.json(), { status: res.status });
}
