import { NextRequest, NextResponse } from "next/server";

// Rotas que nunca precisam de auth
const PUBLIC_EXACT = new Set(["/login", "/register"]);
// /teleconsulta/sala/ é o link que a paciente recebe: ela não tem conta no sistema
const PUBLIC_PREFIX = ["/_next/", "/api/", "/icons/", "/assets/", "/favicon", "/manifest", "/sw.js", "/icon", "/apple-icon", "/teleconsulta/sala/"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Deixa passar prefixos públicos (assets, API proxy, etc.)
  if (PUBLIC_PREFIX.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Deixa passar rotas exatas públicas — incluindo /login sem redirect
  // (o próprio /login limpa o cookie via useEffect, não bloquear aqui)
  if (PUBLIC_EXACT.has(pathname)) {
    return NextResponse.next();
  }

  // Para qualquer outra rota: exige cookie de autenticação
  const auth = req.cookies.get("mt_auth2")?.value;
  if (auth !== "1") {
    const loginUrl = new URL("/login", req.url);
    // Preserva a rota original para redirecionar após login
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Aplica o middleware a tudo, exceto arquivos estáticos do Next.js
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest).*)"],
};
