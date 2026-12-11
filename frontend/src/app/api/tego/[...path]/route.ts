import { NextRequest, NextResponse } from "next/server";

const B = process.env.BACKEND_URL ?? "http://localhost:8000";

// Geração de questões/casos pela IA pode levar até ~60 s
export const maxDuration = 120;

type Ctx = { params: Promise<{ path: string[] }> };

async function proxy(req: NextRequest, method: string, ctx: Ctx) {
  const { path } = await ctx.params;
  const backendPath = ["api", "tego", ...path].join("/");
  const headers: Record<string, string> = {};
  const auth = req.headers.get("authorization");
  if (auth) headers["Authorization"] = auth;

  let body: string | undefined;
  if (method !== "GET") {
    try {
      body = JSON.stringify(await req.json());
      headers["Content-Type"] = "application/json";
    } catch {
      /* sem corpo */
    }
  }

  try {
    const res = await fetch(`${B}/${backendPath}${req.nextUrl.search}`, { method, headers, body });
    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text || `Erro ${res.status} no servidor` };
    }
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "Servidor indisponível. Tente de novo em instantes." }, { status: 502 });
  }
}

export const GET = (req: NextRequest, ctx: Ctx) => proxy(req, "GET", ctx);
export const POST = (req: NextRequest, ctx: Ctx) => proxy(req, "POST", ctx);
