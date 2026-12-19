"use client";

import React, { useState } from "react";
import { Campo } from "@/components/Campo";
import { Esqueleto } from "@/components/Esqueleto";
import { useDados } from "@/lib/dados";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/tego-api";
import { ROLE_LABEL, fmtData } from "@/lib/historico-types";
import { ConfirmarModal, type Confirmacao } from "@/components/ConfirmarModal";

export type Turma = {
  id: string; nome: string; codigo?: string; ativa: boolean; created_at: string;
  alunos: number; docentes: number; criador: string | null; meu_papel: string | null;
};
type Membro = { id: string; nome: string; email: string; role: string; papel: string; entrou_em: string };

const botao: React.CSSProperties = {
  padding: ".45rem .9rem", borderRadius: 8, border: "none", background: "var(--brand)",
  color: "#fff", fontWeight: 700, cursor: "pointer",
};
const botaoClaro: React.CSSProperties = {
  padding: ".35rem .7rem", borderRadius: 8, border: "1px solid var(--line)", background: "#fff",
  color: "var(--ink-2)", fontWeight: 600, cursor: "pointer", fontSize: ".8rem",
};
const campo: React.CSSProperties = { width: "100%", height: 40, padding: "0 .7rem", border: "1px solid var(--line)", borderRadius: 8 };
const linha: React.CSSProperties = { alignItems: "flex-end" };

export function useTurmas() {
  const { dados, erro, recarregar } = useDados<{ turmas: Turma[] }>("/api/turmas");
  return { turmas: dados?.turmas ?? (erro ? [] : null), erro, recarregar };
}

/** Card do aluno: entrar numa turma com o código do mentor. */
export function EntrarTurma({ turmas, onMudou }: { turmas: Turma[] | null; onMudou: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar() {
    if (!codigo.trim()) return;
    setEnviando(true); setMsg("");
    try {
      const r = await apiPost<{ turma: { nome: string } }>("/api/turmas/entrar", { codigo: codigo.trim() });
      setMsg(`Você entrou na turma "${r.turma.nome}".`);
      setCodigo("");
      onMudou();
    } catch (e) {
      setMsg(e instanceof Error ? e.message.replace("Não foi possível carregar: ", "") : "Código inválido.");
    } finally { setEnviando(false); }
  }

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 6px" }}>Minha turma</h3>
      {turmas && turmas.length > 0 ? (
        <p style={{ margin: "0 0 10px", fontSize: ".88rem" }}>
          Você está em: <strong>{turmas.map((t) => t.nome).join(", ")}</strong>. O mentor da turma acompanha seu histórico.
        </p>
      ) : (
        <p style={{ margin: "0 0 10px", fontSize: ".88rem", color: "var(--ink-3)" }}>
          Peça o código da turma ao seu mentor. Só os mentores das suas turmas veem o seu desempenho.
        </p>
      )}
      <div className="row" style={linha}>
        <Campo rotulo="Código da turma" style={{ width: 180 }}>
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ex.: K7MQ2P" maxLength={12} style={{ ...campo, letterSpacing: ".06em" }} />
        </Campo>
        <button onClick={entrar} disabled={enviando || !codigo.trim()} style={{ ...botao, opacity: enviando || !codigo.trim() ? 0.6 : 1 }}>
          {enviando ? "Entrando…" : "Entrar na turma"}
        </button>
        {msg && <span style={{ fontSize: ".85rem", color: "var(--ink-2)" }}>{msg}</span>}
      </div>
    </div>
  );
}

/** Aba do professor/mentor/admin: criar turmas, ver código e membros. */
export function GerenciarTurmas({ turmas, erroLista, onMudou, role }: { turmas: Turma[] | null; erroLista?: string; onMudou: () => void; role: string }) {
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [membros, setMembros] = useState<Membro[] | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [codigoEntrar, setCodigoEntrar] = useState("");

  async function criar() {
    if (nome.trim().length < 2) return;
    setErro("");
    try { await apiPost("/api/turmas", { nome: nome.trim() }); setNome(""); onMudou(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao criar a turma."); }
  }

  async function abrir(id: string) {
    if (aberta === id) { setAberta(null); return; }
    setAberta(id); setMembros(null);
    try { setMembros((await apiGet<{ membros: Membro[] }>(`/api/turmas/${id}`)).membros); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao abrir a turma."); }
  }

  const [confirma, setConfirma] = useState<Confirmacao | null>(null);
  function remover(t: Turma, m: Membro) {
    setConfirma({
      titulo: "Remover da turma?", nome: m.nome, detalhe: `Turma: ${t.nome}`, acao: "Remover",
      texto: "A pessoa sai desta turma. Para voltar, ela precisa do código da turma.",
      onConfirmar: async () => { await apiDelete(`/api/turmas/${t.id}/membros/${m.id}`); setAberta(null); onMudou(); },
    });
  }

  async function alterar(id: string, corpo: Record<string, unknown>) {
    try { await apiPatch(`/api/turmas/${id}`, corpo); onMudou(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao alterar a turma."); }
  }

  async function entrarComoMentor() {
    if (!codigoEntrar.trim()) return;
    try { await apiPost("/api/turmas/entrar", { codigo: codigoEntrar.trim() }); setCodigoEntrar(""); onMudou(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Código inválido."); }
  }

  function copiar(t: Turma) {
    const texto = `Entre na turma "${t.nome}" do TEGO AprovaIA: abra ${window.location.origin}/historico e use o código ${t.codigo}`;
    navigator.clipboard?.writeText(texto).then(() => { setCopiado(t.id); setTimeout(() => setCopiado(null), 2000); });
  }

  return (
    <div className="stack">
      <ConfirmarModal pedido={confirma} onFechar={() => setConfirma(null)} />
      {(erro || erroLista) && <div role="alert" className="card" style={{ background: "var(--bad-50)", color: "var(--bad)", borderColor: "var(--bad)" }}>{erro || erroLista}</div>}

      <div className="card">
        <h3 style={{ margin: "0 0 6px" }}>Nova turma</h3>
        <p style={{ margin: "0 0 10px", fontSize: ".85rem", color: "var(--ink-3)" }}>
          Crie a turma e envie o código aos alunos. {role === "admin" ? "Como administrador, você vê todas as turmas." : "Você verá o histórico de quem entrar."}
        </p>
        <div className="row" style={linha}>
          <Campo rotulo="Nome da turma" style={{ flex: "1 1 220px" }}>
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: TEGO 2027 manhã" maxLength={120} style={campo} />
          </Campo>
          <button onClick={criar} disabled={nome.trim().length < 2} style={{ ...botao, opacity: nome.trim().length < 2 ? 0.6 : 1 }}>Criar turma</button>
        </div>
        <div className="row" style={{ ...linha, marginTop: 14 }}>
          <Campo rotulo="Código de outra turma" style={{ flex: "0 1 220px" }}>
            <input value={codigoEntrar} onChange={(e) => setCodigoEntrar(e.target.value.toUpperCase())} placeholder="Ex.: K7MQ2P" maxLength={12} style={campo} />
          </Campo>
          <button onClick={entrarComoMentor} style={botaoClaro}>Entrar como co-mentor</button>
        </div>
      </div>

      {turmas === null && <Esqueleto linhas={3} />}
      {turmas && turmas.length === 0 && !erroLista && <div className="card" style={{ color: "var(--ink-3)" }}>Nenhuma turma ainda.</div>}

      {turmas?.map((t) => (
        <div key={t.id} className="card" style={{ marginTop: 0, opacity: t.ativa ? 1 : 0.7 }}>
          <div className="row between">
            <div style={{ flex: "1 1 240px", minWidth: 0, overflowWrap: "anywhere" }}>
              <strong>{t.nome}</strong>{!t.ativa && <span style={{ marginLeft: 6, color: "var(--ink-3)" }}>(desativada)</span>}
              <div style={{ fontSize: ".78rem", color: "var(--ink-3)" }}>
                {t.alunos} {t.alunos === 1 ? "aluno" : "alunos"} · {t.docentes} {t.docentes === 1 ? "mentor" : "mentores"}
                {t.criador ? ` · criada por ${t.criador}` : ""} · {fmtData(t.created_at, false)}
              </div>
            </div>
            {t.codigo && (
              <div className="row">
                <span style={{ fontFamily: "monospace", fontSize: "1.2rem", fontWeight: 800, letterSpacing: ".15em", color: "var(--brand)" }}>{t.codigo}</span>
                <button onClick={() => copiar(t)} style={botaoClaro}>{copiado === t.id ? "Copiado ✓" : "Copiar convite"}</button>
              </div>
            )}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button onClick={() => abrir(t.id)} style={botaoClaro}>{aberta === t.id ? "Ocultar membros" : "Ver membros"}</button>
            <button onClick={() => confirm("Gerar um novo código? O código atual deixa de funcionar.") && alterar(t.id, { novo_codigo: true })} style={botaoClaro}>Novo código</button>
            <button onClick={() => alterar(t.id, { ativa: !t.ativa })} style={botaoClaro}>{t.ativa ? "Desativar" : "Reativar"}</button>
          </div>
          {aberta === t.id && (
            <div style={{ marginTop: 10 }}>
              {membros === null ? <Esqueleto linhas={2} /> : membros.map((m) => (
                <div key={m.id} className="row between" style={{ borderTop: "1px solid var(--line)", padding: "6px 0", fontSize: ".86rem" }}>
                  <span style={{ flex: "1 1 200px", minWidth: 0, overflowWrap: "anywhere" }}><strong>{m.nome}</strong> <span style={{ color: "var(--ink-3)" }}>· {m.papel === "docente" ? (ROLE_LABEL[m.role] ?? "Mentor") : "Aluno"} · {m.email}</span></span>
                  <button onClick={() => remover(t, m)} style={{ ...botaoClaro, color: "var(--bad)" }}>Remover</button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
