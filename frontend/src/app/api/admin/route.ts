import { NextRequest, NextResponse } from "next/server";
const B = process.env.BACKEND_URL ?? "http://localhost:8000";

async function proxy(req: NextRequest, method: string) {
  const path = req.nextUrl.pathname.replace("/api/", "api/");
  const auth = req.headers.get("authorization") ?? "";
  const headers: Record<string, string> = { Authorization: auth };
  let body: string | undefined;
  if (method !== "GET") {
    try { body = JSON.stringify(await req.json()); headers["Content-Type"] = "application/json"; }
    catch { /* no body */ }
  }
  const res = await fetch(`${B}/${path}`, { method, headers, body });
  return NextResponse.json(await res.json(), { status: res.status });
}

export const GET    = (req: NextRequest) => proxy(req, "GET");
export const POST   = (req: NextRequest) => proxy(req, "POST");
export const PATCH  = (req: NextRequest) => proxy(req, "PATCH");
export const DELETE = (req: NextRequest) => proxy(req, "DELETE");
