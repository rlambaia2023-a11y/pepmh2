"use client";

import { useCallback, useEffect, useState } from "react";
import { AgendaCalendario, type Consulta } from "@/components/agenda/AgendaCalendario";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/tego-api";

export default function AgendaPage() {
  // Consultas reais do médico logado (antes eram exemplos fixos no código)
  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [consultaDia, setConsultaDia] = useState<Consulta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await apiGet<{ consultas: Consulta[] }>("/api/agenda/minha-agenda");
      setConsultas(r.consultas ?? []);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar a agenda.");
    } finally { setCarregando(false); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvar(dados: Partial<Consulta>, existente: Consulta | null) {
    if (existente) await apiPatch(`/api/agenda/consulta/${existente.id}`, dados);
    else await apiPost("/api/agenda/consulta", dados);
    await carregar();
  }

  async function excluir(c: Consulta) {
    await apiDelete(`/api/agenda/consulta/${c.id}`);
    if (consultaDia?.id === c.id) setConsultaDia(null);
    await carregar();
  }

  const hoje = new Date();
  const consultasHoje = consultas.filter(
    (c) => new Date(c.data_hora).toDateString() === hoje.toDateString()
  ).sort((a, b) => a.data_hora.localeCompare(b.data_hora));

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* Navbar */}
      <nav className="bg-slate-800 border-b border-slate-700 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <a href="/" className="text-slate-400 hover:text-white text-sm">← APROVA_TEGO</a>
          <span className="text-slate-600">|</span>
          <h1 className="text-white font-semibold">📅 Agenda GO</h1>
        </div>
        <div className="text-slate-400 text-xs" suppressHydrationWarning>
          {hoje.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
        </div>
      </nav>

      <div className="p-5 space-y-5">
        {erro && <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-lg px-3 py-2">{erro}</div>}
        {carregando && <div className="text-slate-400 text-sm">Carregando agenda…</div>}
        {/* KPIs do dia */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Hoje",         value: consultasHoje.length,                                              sub: "consultas" },
            { label: "Confirmadas",  value: consultasHoje.filter(c => c.status === "confirmada").length,        sub: "de " + consultasHoje.length },
            { label: "Realizadas",   value: consultasHoje.filter(c => c.status === "realizada").length,         sub: "concluídas" },
            { label: "Pré-natal",    value: consultasHoje.filter(c => c.tipo === "pre_natal").length,           sub: "gestantes hoje" },
          ].map((k, i) => (
            <div key={i} className="bg-slate-800 rounded-xl border border-slate-700 p-4 text-center">
              <div className="text-2xl font-bold text-white">{k.value}</div>
              <div className="text-xs text-slate-400 mt-1">{k.label}</div>
              <div className="text-xs text-slate-600">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Layout: calendário + lista do dia */}
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-5">
          {/* Calendário semanal */}
          <AgendaCalendario
            consultas={consultas}
            onConsultaClick={setConsultaDia}
            onSalvar={salvar}
            onExcluir={excluir}
          />

          {/* Lista do dia */}
          <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between">
              <h3 className="text-white font-medium text-sm" suppressHydrationWarning>
                Hoje — {hoje.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
              </h3>
              <span className="text-xs text-slate-400">{consultasHoje.length} consultas</span>
            </div>
            <div className="divide-y divide-slate-700/50 max-h-[600px] overflow-y-auto">
              {consultasHoje.length === 0 && (
                <div className="p-6 text-center text-slate-500 text-sm">
                  Nenhuma consulta hoje. Clique num horário do calendário para agendar.
                </div>
              )}
              {consultasHoje.map((c) => {
                const hora = new Date(c.data_hora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                const statusCor: Record<string, string> = {
                  agendada: "text-slate-400", confirmada: "text-green-400",
                  em_atendimento: "text-yellow-400", realizada: "text-slate-500",
                  falta: "text-red-400",
                };
                return (
                  <button
                    key={c.id}
                    onClick={() => setConsultaDia(c)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-700/50 transition-colors ${
                      consultaDia?.id === c.id ? "bg-slate-700/50" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-400 font-mono">{hora}</span>
                      <span className={`text-xs ${statusCor[c.status] ?? "text-slate-400"}`}>
                        ●
                      </span>
                    </div>
                    <div className="text-sm text-white font-medium mt-0.5 truncate">{c.paciente}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {c.tipo === "pre_natal" && c.ig_prevista
                        ? `Pré-natal · ${c.ig_prevista}`
                        : c.tipo}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Protocolo de retorno pré-natal */}
            {consultaDia && consultaDia.tipo === "pre_natal" && consultaDia.ig_prevista && (
              <div className="p-4 border-t border-slate-700 bg-pink-900/20">
                <div className="text-xs text-pink-400 font-semibold mb-1">🔄 Protocolo FEBRASGO</div>
                <div className="text-xs text-slate-300">
                  {consultaDia.paciente} · {consultaDia.ig_prevista}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Próximo retorno: conforme IG na consulta de hoje
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
