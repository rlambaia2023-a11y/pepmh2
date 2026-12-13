import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // versão publicada (commit) embutida no app: o celular compara com /api/versao e se atualiza sozinho
  env: { NEXT_PUBLIC_VERSAO: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7) },
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000"] },
  },
};

export default nextConfig;
