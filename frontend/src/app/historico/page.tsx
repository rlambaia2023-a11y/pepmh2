"use client";

import { CampoData } from "@/components/CampoData";
import React, { useCallback, useEffect, useState } from "react";
import { HistoricoView } from "@/components/historico/HistoricoView";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/tego-api";
import { AlunoResumo, Historico, ROLE_LABEL, fmtData } from "@/lib/historico-types";
import { ConfirmarModal, type Confirmacao } from "@/components/ConfirmarModal";
import { Paginacao } from "@/components/Paginacao";
import { buscarPessoas, paginar } from "@/lib/listas";
import { EntrarTurma, GerenciarTurmas, useTurmas } from "@/components/historico/Turmas";

type Aba = "meu" | "alunos" | "turmas";
const DOCENTES = ["admin", "professor", "mentor"];

export default function HistoricoPage() {
  const [role, setRole] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("meu");
  const [meu, setMeu] = useState<Historico | null>(null);
  const [alunos, setAlunos] = useState<AlunoResumo[] | null>(null);
  const [alunoSel, setAlunoSel] = useState<Historico | null>(null);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [dataProva, setDataProva] = useState("");
  const [dataProvaOk, setDataProvaOk] = useState(true);
  const [msgData, setMsgData] = useState("");
  const [nota, setNota] = useState("");
  const [salvandoNota, setSalvandoNota] = useState(false);
  const [filtroTurma, setFiltroTurma] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [pagina, setPagina] = useState(1);
  const [confirma, setConfirma] = useState<Confirmacao | null>(null);
  const { turmas, recarregar: recarregarTurmas } = useTurmas();

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem("mt_user") || "null");
      setRole(u?.role ?? "aluno");
    } catch { setRole("aluno"); }
  }, []);

  const docente = role !== null && DOCENTES.includes(role);

  const carregarMeu = useCallback(async () => {
    setCarregando(true); setErro("");
    try {
      const h = await apiGet<Historico>("/api/historico/me");
      setMeu(h);
      setDataProva(h.preferencias.data_prova ?? "");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar o histórico.");
    } finally { setCarregando(false); }
  }, []);

  const carregarAlunos = useCallback(async () => {
    setErro("");
    try {
      const r = await apiGet<{ alunos: AlunoResumo[] }>(`/api/historico/alunos${filtroTurma ? `?turma_id=${filtroTurma}` : ""}`);
      setAlunos(r.alunos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar os alunos.");
    }
  }, [filtroTurma]);

  useEffect(() => { if (role) carregarMeu(); }, [role, carregarMeu]);
  useEffect(() => { if (aba === "alunos" && docente) carregarAlunos(); }, [filtroTurma]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (aba === "alunos" && docente && alunos === null) carregarAlunos(); }, [aba, docente, alunos, carregarAlunos]);

  // master, professores e mentores podem apagar simulados (os seus e os dos alunos das suas turmas)
  function apagarSimulado(id: string, dono: { id: string; nome: string }, meuProprio: boolean) {
    setConfirma({
      titulo: "Apagar este simulado?", nome: dono.nome, detalhe: meuProprio ? "Seu simulado" : "Simulado do aluno", acao: "Apagar de vez",
      texto: "Ele sai do histórico e as notas dele deixam de contar. Não dá para desfazer.",
      onConfirmar: async () => {
        await apiDelete(`/api/historico/simulados/${id}`);
        if (meuProprio) await carregarMeu(); else { await abrirAluno(dono.id); setAlunos(null); }
      },
    });
  }

  async function abrirAluno(id: string) {
    setErro(""); setAlunoSel(null);
    try {
      setAlunoSel(await apiGet<Historico>(`/api/historico/alunos/${id}`));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao abrir o aluno.");
    }
  }

  async function salvarData() {
    if (!dataProvaOk) { setMsgData("Confira a data: use dd/mm/aaaa."); return; }
    setMsgData("");
    try {
      await apiPatch("/api/historico/preferencias", { data_prova: dataProva || null });
      setMsgData("Data salva.");
      carregarMeu();
    } catch (e) {
      setMsgData(e instanceof Error ? e.message : "Erro ao salvar.");
    }
  }

  async function salvarNota() {
    if (!alunoSel || !nota.trim()) return;
    setSalvandoNota(true);
    try {
      await apiPost(`/api/historico/alunos/${alunoSel.usuario.id}/anotacoes`, { texto: nota.trim() });
      setNota("");
      await abrirAluno(alunoSel.usuario.id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao salvar a anotação.");
    } finally { setSalvandoNota(false); }
  }

  const filtrados = buscarPessoas(alunos ?? [], busca)
    .filter((a) => !filtroStatus || (filtroStatus === "alerta") === (a.alertas.length > 0));
  const pag = paginar(filtrados, pagina);
  useEffect(() => { setPagina(1); }, [busca, filtroStatus, filtroTurma]);

  const btnAba = (id: Aba, label: string) => (
    <button onClick={() => { setAba(id); setAlunoSel(null); }}
      style={{
        padding: ".5rem 1rem", borderRadius: ".6rem", border: "none", cursor: "pointer", fontWeight: 700,
        background: aba === id ? "var(--brand)" : "#f3f4f6", color: aba === id ? "#fff" : "var(--ink-2)",
      }}>{label}</button>
  );

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto" }}>
      <div className="pagehead">
        <div>
          <h1 style={{ margin: 0, fontSize: "1.4rem" }}>📈 Histórico</h1>
          <p style={{ margin: "2px 0 0", color: "var(--ink-3)", fontSize: ".85rem" }}>
            {docente ? "Seu histórico e o acompanhamento dos alunos" : "Tudo o que você estudou na plataforma"}
            {role ? ` · ${ROLE_LABEL[role] ?? role}` : ""}
          </p>
        </div>
        {docente && <div className="row">{btnAba("meu", "Meu histórico")}{btnAba("alunos", "Alunos")}{btnAba("turmas", "Turmas")}</div>}
      </div>

      <ConfirmarModal pedido={confirma} onFechar={() => setConfirma(null)} />

      {erro && (
        <div className="card" style={{ background: "var(--bad-50)", borderColor: "var(--bad)", color: "var(--bad)", marginBottom: 14 }}>
          {erro}
        </div>
      )}

      {aba === "meu" && (
        <>
          {carregando && !meu && <div className="card">Carregando histórico…</div>}
          {meu && (
            <>
              {!docente && <EntrarTurma turmas={turmas} onMudou={() => { recarregarTurmas(); }} />}
              <div className="card row" style={{ marginBottom: 14 }}>
                <label htmlFor="data-prova" style={{ fontWeight: 600 }}>Data da sua prova:</label>
                <div><CampoData id="data-prova" value={dataProva} onChange={(iso, ok) => { setDataProva(iso); setDataProvaOk(ok); }}
                  className="border border-slate-200 rounded-lg px-3 py-1.5 w-36" /></div>
                <button onClick={salvarData}
                  style={{ padding: ".45rem .9rem", borderRadius: 8, border: "none", background: "var(--brand)", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                  Salvar
                </button>
                {msgData && <span style={{ fontSize: ".85rem", color: "var(--ink-3)" }}>{msgData}</span>}
              </div>
              <HistoricoView h={meu} onApagarSimulado={docente ? (id) => apagarSimulado(id, meu.usuario, true) : undefined} />
            </>
          )}
        </>
      )}

      {aba === "alunos" && docente && !alunoSel && (
        <div className="card">
          <div className="row between" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>Alunos ({alunos?.length ?? "…"})</h3>
            {turmas && turmas.length > 0 && (
              <select value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)} aria-label="Filtrar por turma"
                style={{ padding: ".45rem .7rem", border: "1px solid var(--line)", borderRadius: 8 }}>
                <option value="">Todas as minhas turmas</option>
                {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            )}
            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} aria-label="Filtrar por status"
              style={{ padding: ".45rem .7rem", border: "1px solid var(--line)", borderRadius: 8 }}>
              <option value="">Todos os status</option>
              <option value="alerta">Com alerta</option>
              <option value="ok">Sem alerta</option>
            </select>
            <input type="search" aria-label="Buscar aluno por nome ou e-mail" placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)}
              style={{ padding: ".45rem .7rem", border: "1px solid var(--line)", borderRadius: 8, minWidth: 260 }} />
          </div>
          {alunos === null && <p>Carregando alunos…</p>}
          {alunos !== null && filtrados.length === 0 && (
            <p style={{ color: "var(--ink-3)" }}>
              {alunos.length === 0 && role !== "admin"
                ? "Nenhum aluno nas suas turmas ainda. Na aba Turmas, crie uma turma e envie o código aos alunos."
                : "Nenhum aluno encontrado."}
            </p>
          )}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".86rem" }}>
              {filtrados.length > 0 && (
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--ink-3)" }}>
                    <th style={{ padding: "6px 4px" }}>Aluno</th><th>Questões</th><th>Acerto</th><th>Aulas</th><th>Última atividade</th><th>Alertas</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {pag.itens.map((a) => (
                  <tr key={a.id} onClick={() => abrirAluno(a.id)} style={{ borderTop: "1px solid var(--line)", cursor: "pointer" }}>
                    <td style={{ padding: "8px 4px" }}><strong>{a.nome}</strong><div style={{ color: "var(--ink-3)", fontSize: ".75rem" }}>{a.email}{a.turmas?.length ? ` · ${a.turmas.join(", ")}` : ""}</div></td>
                    <td>{a.questoes}</td>
                    <td style={{ fontWeight: 700, color: a.taxa === null ? "var(--ink-3)" : a.taxa >= 60 ? "var(--ok)" : "var(--bad)" }}>
                      {a.taxa !== null ? `${a.taxa}%` : "—"}
                    </td>
                    <td>{a.aulas}</td>
                    <td>{fmtData(a.ultima_atividade)}</td>
                    <td>
                      {a.alertas.length === 0 ? <span style={{ color: "var(--ok)" }}>✓</span> :
                        a.alertas.map((x) => (
                          <span key={x} style={{ display: "inline-block", margin: "2px 4px 2px 0", padding: "1px 8px", borderRadius: 99, background: "var(--warn-50)", color: "var(--warn)", fontSize: ".72rem", fontWeight: 600 }}>{x}</span>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacao {...pag} onPagina={setPagina} />
        </div>
      )}

      {aba === "turmas" && docente && role && (
        <GerenciarTurmas turmas={turmas} role={role} onMudou={() => { recarregarTurmas(); setAlunos(null); }} />
      )}

      {aba === "alunos" && docente && alunoSel && (
        <div className="stack">
          <div className="card row between">
            <div>
              <h2 style={{ margin: 0, fontSize: "1.15rem" }}>{alunoSel.usuario.nome}</h2>
              <div style={{ color: "var(--ink-3)", fontSize: ".82rem" }}>
                {alunoSel.usuario.email} · na plataforma desde {fmtData(alunoSel.usuario.desde, false)}
              </div>
            </div>
            <button onClick={() => setAlunoSel(null)}
              style={{ padding: ".45rem .9rem", borderRadius: 8, border: "1px solid var(--line)", background: "#fff", cursor: "pointer", fontWeight: 600 }}>
              ← Voltar à lista
            </button>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 8px" }}>Acompanhamento do mentor</h3>
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={4000}
              placeholder="Ex.: combinamos reforçar Uroginecologia esta semana e fazer 30 questões por dia."
              style={{ width: "100%", padding: ".6rem", border: "1px solid var(--line)", borderRadius: 8, fontFamily: "inherit", boxSizing: "border-box" }} />
            <button onClick={salvarNota} disabled={salvandoNota || !nota.trim()}
              style={{ marginTop: 8, padding: ".45rem .9rem", borderRadius: 8, border: "none", background: "var(--brand)", color: "#fff", fontWeight: 700, cursor: "pointer", opacity: salvandoNota || !nota.trim() ? 0.6 : 1 }}>
              {salvandoNota ? "Salvando…" : "Salvar anotação"}
            </button>
            {(alunoSel.anotacoes ?? []).map((n) => (
              <div key={n.id} style={{ borderTop: "1px solid var(--line)", marginTop: 10, paddingTop: 8, fontSize: ".86rem" }}>
                <div style={{ color: "var(--ink-3)", fontSize: ".75rem" }}>
                  {n.autor_nome ?? "—"}{n.autor_role ? ` (${ROLE_LABEL[n.autor_role] ?? n.autor_role})` : ""} · {fmtData(n.created_at)}
                </div>
                <div style={{ whiteSpace: "pre-wrap" }}>{n.texto}</div>
              </div>
            ))}
          </div>

          <HistoricoView h={alunoSel} mostrarDocencia={false}
            onApagarSimulado={docente ? (id) => apagarSimulado(id, alunoSel.usuario, false) : undefined} />
        </div>
      )}
    </div>
  );
}
