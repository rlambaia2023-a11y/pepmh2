// Versão publicada agora no servidor. O app compara com a versão que está rodando no aparelho.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { versao: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7) },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
