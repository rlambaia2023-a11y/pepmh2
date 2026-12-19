"use client";

import { useEffect, useState } from "react";
import { dataBR, horaValida, paraISO } from "@/lib/datas";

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

interface PropsHora {
  id?: string;
  value: string;                      // HH:MM ou ""
  onChange: (hora: string, valida: boolean) => void;
  className?: string;
}

/** Hora sempre em 24h (o campo nativo mostra AM/PM em navegador em inglês). */
export function CampoHora({ id, value, onChange, className }: PropsHora) {
  const [texto, setTexto] = useState(value);
  useEffect(() => { if (value) setTexto(value); }, [value]);
  const invalida = texto.length === 5 && !horaValida(texto);

  function digitar(v: string) {
    const n = v.replace(/\D/g, "").slice(0, 4);
    const t = [n.slice(0, 2), n.slice(2)].filter(Boolean).join(":");
    setTexto(t);
    onChange(horaValida(t) ? t : "", horaValida(t));
  }

  return (
    <>
      <input id={id} value={texto} onChange={(e) => digitar(e.target.value)} placeholder="hh:mm"
        inputMode="numeric" autoComplete="off" aria-label="Hora" aria-invalid={invalida} className={className} />
      {invalida && <p className="text-xs text-red-600 mt-1">Hora inválida. Use de 00:00 a 23:59.</p>}
    </>
  );
}
