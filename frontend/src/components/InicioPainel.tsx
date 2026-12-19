"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/tego-api";
import { ehClinico, perfilLocal } from "@/lib/perfis";

type Consulta = { id: string; paciente: string; tipo: string; data_hora: string; status: string; motivo?: string };
type Painel = { ia_ativa: boolean; ia_provedores: string[]; tego_questoes: number | null; prenatal_ativos: number | null };

const CANCELADAS = new Set(["cancelada_medico", "cancelada_paciente", "falta"]);
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function KpiCard({ label, value, sub, color = "" }: { label: string; value: React.ReactNode; sub?: string; color?: string }) {
  return (
    <div className={`kpi-card${color ? " " + color : ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="tiny muted" style={{ marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function Linha({ c, comDia }: { c: Consulta; comDia?: boolean }) {
  return (
    <Link href="/agenda" className="row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--line, #eee)", color: "inherit", textDecoration: "none" }}>
      <span><b>{comDia ? diaHora(c.data_hora) : hora(c.data_hora)}</b> · {c.paciente || "Sem nome"}</span>
      <span className="tiny muted">{c.tipo.replace(/_/g, "-")}{c.status === "confirmada" ? " · confirmada" : ""}</span>
    </Link>
  );
}

export default function InicioPainel() {
  const [consultas, setConsultas] = useState<Consulta[] | null>(null);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState("");
  const [clinico, setClinico] = useState(false);

  useEffect(() => {
    apiGet<Painel>("/api/ia/painel").then(setPainel).catch(() => setPainel(null));
    if (!ehClinico(perfilLocal())) return;       // aluno e mentor não têm agenda clínica
    setClinico(true);
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const fim = new Date(hoje); fim.setDate(fim.getDate() + 8);
    const q = `?inicio=${encodeURIComponent(hoje.toISOString())}&fim=${encodeURIComponent(fim.toISOString())}`;
    apiGet<{ consultas: Consulta[] }>(`/api/agenda/minha-agenda${q}`)
      .then(r => setConsultas((r.consultas || []).filter(c => !CANCELADAS.has(c.status))))
      .catch(e => { setConsultas([]); setErro(e?.message || "Não foi possível carregar a agenda."); });
  }, []);

  const agora = Date.now();
  const fimHoje = new Date(); fimHoje.setHours(23, 59, 59, 999);
  const deHoje = (consultas || []).filter(c => new Date(c.data_hora).getTime() <= fimHoje.getTime());
  const proximo = deHoje.find(c => new Date(c.data_hora).getTime() >= agora - 30 * 60 * 1000 && c.status !== "realizada");
  const proximos7 = (consultas || []).filter(c => new Date(c.data_hora).getTime() > fimHoje.getTime());
  const confirmadas = deHoje.filter(c => c.status === "confirmada").length;
  const carregando = consultas === null;

  if (!clinico) {
    return (
      <div className="kpi-grid">
        <KpiCard label="TEGO questões" value={painel?.tego_questoes ?? "—"} sub="no banco + geradas pela IA" color="warn" />
        <KpiCard label="IA" value={painel ? (painel.ia_ativa ? "Ativa" : "Sem chave") : "…"} sub={painel?.ia_provedores?.join(" · ")} color="ok" />
      </div>
    );
  }

  return (
    <>
      <div className="dash-mid">
        <div className="card dash-next">
          <div className="section-title">Próximo paciente<Link href="/agenda">Ver agenda</Link></div>
          {proximo ? (
            <div style={{ padding: "12px 0" }}>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{proximo.paciente || "Sem nome"}</div>
              <div className="muted small" style={{ margin: "4px 0 12px" }}>
                Hoje às {hora(proximo.data_hora)} · {proximo.tipo.replace(/_/g, "-")}{proximo.motivo ? ` · ${proximo.motivo}` : ""}
              </div>
              <Link href="/agenda" className="btn primary sm">Abrir na agenda</Link>
            </div>
          ) : (
            <div className="dash-next-empty">
              <svg viewBox="0 0 60 60" width={56} height={56} fill="none">
                <circle cx="30" cy="22" r="12" stroke="var(--brand-100)" strokeWidth="2.5" />
                <path d="M6 54c0-13.255 10.745-24 24-24s24 10.745 24 24" stroke="var(--brand-100)" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <p className="muted small" style={{ margin: "10px 0 14px" }}>
                {carregando ? "Carregando agenda…" : "Nenhum próximo paciente para hoje."}
              </p>
              <Link href="/agenda" className="btn primary sm">Agendar</Link>
            </div>
          )}
        </div>

        <div className="kpi-grid">
          <KpiCard label="Consultas hoje" value={carregando ? "…" : deHoje.length} sub={`${confirmadas} confirmada${confirmadas === 1 ? "" : "s"}`} />
          <KpiCard
            label="IA clínica"
            value={painel ? <span style={{ color: painel.ia_ativa ? "var(--ok)" : "var(--warn, #b45309)" }}>{painel.ia_ativa ? "Ativa" : "Sem chave"}</span> : "…"}
            sub={painel?.ia_provedores?.length ? painel.ia_provedores.join(" · ") : "verifique as chaves no servidor"}
            color="ok"
          />
          <KpiCard label="Pré-natal ativos" value={painel?.prenatal_ativos ?? "—"} sub="pacientes nos últimos 60 dias" color="accent" />
          <KpiCard label="TEGO questões" value={painel?.tego_questoes ?? "—"} sub="no banco + geradas pela IA" color="warn" />
        </div>
      </div>

      <div className="dash-bot">
        <div className="card">
          <div className="section-title">Agenda de hoje<Link href="/agenda">Ver agenda</Link></div>
          {erro && <div className="tiny" style={{ color: "var(--danger, #b91c1c)" }}>{erro}</div>}
          {deHoje.length ? deHoje.map(c => <Linha key={c.id} c={c} />) : <div className="dash-empty-msg">{carregando ? "Carregando…" : "Agenda livre hoje."}</div>}
        </div>
        <div className="card">
          <div className="section-title">Próximos 7 dias</div>
          {proximos7.length ? proximos7.slice(0, 8).map(c => <Linha key={c.id} c={c} comDia />) : <div className="dash-empty-msg">{carregando ? "Carregando…" : "Nenhuma consulta nos próximos 7 dias."}</div>}
        </div>
      </div>
    </>
  );
}
