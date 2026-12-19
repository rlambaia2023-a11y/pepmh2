"use client";

import { useEffect, useState } from "react";
import { PacienteModal } from "@/components/pacientes/PacienteModal";
import { useDados } from "@/lib/dados";
import type { Paciente } from "@/lib/pacientes";

/** Saída para quem ainda não tem nenhuma ficha: aparece só nesse caso e some depois do primeiro cadastro. */
export function PrimeiraPaciente({ texto }: { texto: string }) {
  const { dados, recarregar } = useDados<{ pacientes: Paciente[] }>("/api/pacientes/lista?limite=1");
  const [aberto, setAberto] = useState(false);
  const vazia = dados?.pacientes.length === 0;
  useEffect(() => {                            // a ficha também pode nascer na busca de paciente, nesta mesma tela
    if (!vazia) return;
    window.addEventListener("mt-gravou", recarregar);
    return () => window.removeEventListener("mt-gravou", recarregar);
  }, [vazia, recarregar]);
  if (!vazia) return null;
  return (
    <section className="primeira" aria-label="Primeira paciente">
      <div>
        <strong>Nenhuma paciente na sua lista</strong>
        <p>{texto}</p>
      </div>
      <button className="btn primary" onClick={() => setAberto(true)}>Cadastrar primeira paciente</button>
      {aberto && <PacienteModal onFechar={() => setAberto(false)} onSalva={() => { setAberto(false); recarregar(); }} />}
    </section>
  );
}
