"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TegoApiError, apiGet, aoGravar } from "@/lib/tego-api";

/**
 * Dados já carregados, reaproveitados ao trocar de tela.
 * - Só na memória da aba: recarregar a página ou fechar o navegador apaga tudo.
 * - Vale para um único login: outro token (saiu, entrou outra pessoa, trocou a senha) esvazia.
 * - Qualquer gravação esvazia: depois de salvar, a tela sempre busca de novo.
 */
const FRESCO = 30_000;                         // até 30 s não busca de novo; depois mostra o que tem e atualiza

const guardados = new Map<string, { dados: unknown; quando: number }>();
const emCurso = new Map<string, Promise<unknown>>();
let dono: string | null = null;
let geracao = 0;                               // busca começada antes de uma gravação não volta para o cache

export function limparDados() {
  guardados.clear();
  emCurso.clear();
  geracao++;
}
aoGravar(() => { limparDados(); window.dispatchEvent(new Event("mt-gravou")); });

function conferirDono() {
  const token = typeof window === "undefined" ? null : localStorage.getItem("mt_token");
  if (token !== dono) { limparDados(); dono = token; }
}

function guardado<T>(url: string) {
  conferirDono();
  return guardados.get(url) as { dados: T; quando: number } | undefined;
}

function buscar<T>(url: string): Promise<T> {
  conferirDono();
  const aberta = emCurso.get(url);
  if (aberta) return aberta as Promise<T>;     // duas partes da tela pedindo o mesmo dado: uma chamada só
  const minha = geracao;
  const p: Promise<T> = apiGet<T>(url)
    .then((dados) => {
      conferirDono();
      if (minha === geracao) guardados.set(url, { dados, quando: Date.now() });
      return dados;
    })
    .finally(() => { if (emCurso.get(url) === p) emCurso.delete(url); });
  emCurso.set(url, p);
  return p;
}

/** Busca com reaproveitamento. url null = ainda não é hora de buscar. Trocar a url mantém o dado anterior até o novo chegar. */
export function useDados<T>(url: string | null) {
  const [dados, setDados] = useState<T | null>(() => (url ? guardado<T>(url)?.dados ?? null : null));
  const [erro, setErro] = useState("");
  const pedido = useRef(0);                    // descarta resposta atrasada

  const carregar = useCallback(async (sempre: boolean) => {
    if (!url) return;
    const n = ++pedido.current;
    const c = guardado<T>(url);
    if (c) {
      setDados(c.dados); setErro("");
      if (!sempre && Date.now() - c.quando < FRESCO) return;
    }
    try {
      const r = await buscar<T>(url);
      if (n === pedido.current) { setDados(r); setErro(""); }
    } catch (e) {
      if (n !== pedido.current) return;
      if (e instanceof TegoApiError && (e.status === 401 || e.status === 403)) { limparDados(); setDados(null); }
      setErro(e instanceof Error ? e.message : "Não foi possível carregar. Tente de novo.");
    }
  }, [url]);

  useEffect(() => {
    carregar(false);
    return () => { pedido.current++; };
  }, [carregar]);

  const recarregar = useCallback(() => carregar(true), [carregar]);
  return { dados, erro, carregando: dados === null && !erro, recarregar };
}
