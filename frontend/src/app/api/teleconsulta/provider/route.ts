import { NextRequest, NextResponse } from "next/server";
const B = process.env.BACKEND_URL ?? "http://localhost:8000";
export async function GET(req: NextRequest) {
  const path = req.nextUrl.pathname.replace("/api/", "api/");
  const res = await fetch(`${B}/${path}`);
  return NextResponse.json(await res.json(), { status: res.status });
}
