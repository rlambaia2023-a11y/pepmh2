import { NextRequest, NextResponse } from "next/server";

// Download do backup: o proxy comum converte tudo em JSON, aqui o arquivo .zip passa intacto (em stream).
const B = process.env.BACKEND_URL ?? "http://localhost:8000";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const cookieTok = req.cookies.get("mt_tok")?.value;
  const headers: Record<string, string> = {};
  if (auth && auth !== "Bearer null" && auth !== "Bearer undefined") headers["Authorization"] = auth;
  else if (cookieTok) headers["Authorization"] = `Bearer ${decodeURIComponent(cookieTok)}`;
  try {
    const res = await fetch(`${B}/api/admin/backup/completo`, { headers, cache: "no-store" });
    if (!res.ok || !res.body) {
      const text = await res.text();
      let data: unknown;
      try { data = JSON.parse(text); } catch { data = { detail: text || `Erro ${res.status} no servidor` }; }
      return NextResponse.json(data, { status: res.status });
    }
    return new NextResponse(res.body, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": res.headers.get("content-disposition") ?? 'attachment; filename="backup-completo.zip"',
        "X-Backup-Nome": res.headers.get("x-backup-nome") ?? "backup-completo.zip",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ detail: "Servidor indisponível. Tente de novo em instantes." }, { status: 502 });
  }
}
