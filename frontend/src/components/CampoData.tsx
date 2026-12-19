"use client";

import { useEffect, useState } from "react";
import { dataBR } from "@/lib/pacientes";

/** "dd/mm/aaaa" → "AAAA-MM-DD"; null se a data não existir (31/02, por exemplo). */
export function paraISO(br: string): string | null {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

interface Props {
  id?: string;
  value: string;                      // AAAA-MM-DD ou ""
  onChange: (iso: string, valida: boolean) => void;
  className?: string;
}

/** Data sempre em dd/mm/aaaa, qualquer que seja o idioma do navegador. */
export function CampoData({ id, value, onChange, className }: Props) {
  const [texto, setTexto] = useState(dataBR(value));
  useEffect(() => { if (value) setTexto(dataBR(value)); }, [value]);
  const invalida = texto.length === 10 && !paraISO(texto);

  function digitar(v: string) {
    const n = v.replace(/\D/g, "").slice(0, 8);
    const t = [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/");
    setTexto(t);
    const iso = paraISO(t);
    onChange(iso ?? "", !t || !!iso);
  }

  return (
    <>
      <input id={id} value={texto} onChange={(e) => digitar(e.target.value)} placeholder="dd/mm/aaaa"
        inputMode="numeric" autoComplete="off" aria-invalid={invalida} className={className} />
      {invalida && <p className="text-xs text-red-600 mt-1">Esta data não existe.</p>}
    </>
  );
}
