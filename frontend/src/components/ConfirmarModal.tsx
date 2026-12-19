"use client";

import { useEffect, useState } from "react";

export interface Confirmacao {
  titulo: string;
  /** Quem será afetado: aparece sempre em destaque. */
  nome: string;
  detalhe?: string;
  texto: string;
  acao: string;
  /** Devolve a mensagem de erro para manter a janela aberta, ou nada se deu certo. */
  onConfirmar: () => Promise<string | void>;
}

/** Janela única de confirmação para ação que tira acesso ou apaga dado de alguém. */
export function ConfirmarModal({ pedido, onFechar }: { pedido: Confirmacao | null; onFechar: () => void }) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    setErro("");
    if (!pedido) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [pedido]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pedido) return null;

  async function confirmar() {
    setEnviando(true); setErro("");
    try {
      const falha = await pedido!.onConfirmar();
      if (falha) setErro(falha); else onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro de conexão. Tente de novo.");
    } finally { setEnviando(false); }
  }

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="conf-titulo" aria-describedby="conf-texto" style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1001, padding: "1rem",
      display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div style={{ background: "#fff", borderRadius: "1rem", padding: "1.75rem", width: "100%", maxWidth: 430 }}>
        <h3 id="conf-titulo" style={{ margin: "0 0 .75rem", fontSize: "1.05rem", color: "var(--bad)" }}>{pedido.titulo}</h3>
        <div style={{ background: "var(--bg)", borderRadius: 8, padding: ".65rem .85rem", marginBottom: ".75rem", overflowWrap: "anywhere" }}>
          <strong>{pedido.nome}</strong>
          {pedido.detalhe && <div style={{ fontSize: ".8rem", color: "var(--ink-2)" }}>{pedido.detalhe}</div>}
        </div>
        <p id="conf-texto" style={{ margin: "0 0 1rem", fontSize: ".86rem", lineHeight: 1.5, color: "var(--ink-2)" }}>{pedido.texto}</p>
        {erro && <div role="alert" style={{ fontSize: ".82rem", color: "var(--bad)", marginBottom: "1rem" }}>{erro}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" autoFocus onClick={onFechar} disabled={enviando}>Cancelar</button>
          <button type="button" className="btn" onClick={confirmar} disabled={enviando}
            style={{ background: "var(--bad)", borderColor: "var(--bad)", color: "#fff" }}>
            {enviando ? "Aguarde…" : pedido.acao}
          </button>
        </div>
      </div>
    </div>
  );
}
