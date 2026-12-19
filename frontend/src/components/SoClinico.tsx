"use client";

import { ehClinico, usePerfil } from "@/lib/perfis";

/** Mostra o conteúdo só para quem tem acesso clínico. É apresentação: quem barra de verdade é o servidor. */
export default function SoClinico({ children }: { children: React.ReactNode }) {
  return ehClinico(usePerfil()) ? <>{children}</> : null;
}
