"use client";

import { useEffect, useState } from "react";
import { ehClinico, perfilLocal } from "@/lib/perfis";

/** Mostra o conteúdo só para quem tem acesso clínico. É apresentação: quem barra de verdade é o servidor. */
export default function SoClinico({ children }: { children: React.ReactNode }) {
  const [ok, setOk] = useState(false);
  useEffect(() => { setOk(ehClinico(perfilLocal())); }, []);
  return ok ? <>{children}</> : null;
}
