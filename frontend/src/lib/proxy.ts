import { NextRequest, NextResponse } from "next/server";

const B = process.env.BACKEND_URL ?? "http://localhost:8000";

export type Ctx = { params: Promise<{ path: string[] }> };

// Repassa a chamada ao backend com o token de login e devolve sempre JSON.
export async function proxyTo(prefix: string, req: NextRequest, method: string, ctx: Ctx) {
  const { path } = await ctx.params;
  const backendPath = ["api", prefix, ...path].join("/");
  const headers: Record<string, string> = {};
  // Login: cabeçalho da tela ou, se a tela não mandou, o cookie de sessão gravado no login
  const auth = req.headers.get("authorization");
  const cookieTok = req.cookies.get("mt_tok")?.value;
  if (auth && auth !== "Bearer null" && auth !== "Bearer undefined") headers["Authorization"] = auth;
  else if (cookieTok) headers["Authorization"] = `Bearer ${decodeURIComponent(cookieTok)}`;

  // Endereço em que a pessoa abriu o sistema: o backend usa para validar Face ID/biometria
  headers["X-App-Host"] = req.headers.get("host") ?? "";

  let body: string | undefined;
  if (method !== "GET" && method !== "DELETE") {
    try {
      body = JSON.stringify(await req.json());
      headers["Content-Type"] = "application/json";
    } catch {
      /* sem corpo */
    }
  }

  try {
    const res = await fetch(`${B}/${backendPath}${req.nextUrl.search}`, { method, headers, body, cache: "no-store" });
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

// Encaminha para um caminho fixo do backend (login, cadastro, Face ID...). Sempre devolve JSON,
// mesmo quando o servidor cai ou responde fora do formato.
export async function proxyPath(backendPath: string, req: NextRequest, method: string) {
  const path = backendPath.replace(/^\/+/, "").split("/").filter(Boolean);
  const prefix = path.shift() === "api" ? path.shift() ?? "" : "";
  return proxyTo(prefix, req, method, { params: Promise.resolve({ path }) });
}

export function makeRoutes(prefix: string) {
  return {
    GET: (req: NextRequest, ctx: Ctx) => proxyTo(prefix, req, "GET", ctx),
    POST: (req: NextRequest, ctx: Ctx) => proxyTo(prefix, req, "POST", ctx),
    PATCH: (req: NextRequest, ctx: Ctx) => proxyTo(prefix, req, "PATCH", ctx),
    DELETE: (req: NextRequest, ctx: Ctx) => proxyTo(prefix, req, "DELETE", ctx),
  };
}
