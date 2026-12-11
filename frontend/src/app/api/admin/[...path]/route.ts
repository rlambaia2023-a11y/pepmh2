import { NextRequest, NextResponse } from "next/server";
const B = process.env.BACKEND_URL ?? "http://localhost:8000";

type Ctx = { params: Promise<{ path: string[] }> };

async function proxy(req: NextRequest, method: string, ctx: Ctx) {
  const { path } = await ctx.params;
  const backendPath = ["api", "admin", ...path].join("/");
  const auth = req.headers.get("authorization") ?? "";
  const headers: Record<string, string> = { Authorization: auth };
  let body: string | undefined;
  if (method !== "GET") {
    try { body = JSON.stringify(await req.json()); headers["Content-Type"] = "application/json"; }
    catch { /* no body */ }
  }
  const res = await fetch(`${B}/${backendPath}`, { method, headers, body });
  return NextResponse.json(await res.json(), { status: res.status });
}

export const GET    = (req: NextRequest, ctx: Ctx) => proxy(req, "GET", ctx);
export const POST   = (req: NextRequest, ctx: Ctx) => proxy(req, "POST", ctx);
export const PATCH  = (req: NextRequest, ctx: Ctx) => proxy(req, "PATCH", ctx);
export const DELETE = (req: NextRequest, ctx: Ctx) => proxy(req, "DELETE", ctx);
