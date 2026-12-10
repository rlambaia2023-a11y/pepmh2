"use client";

import { useState } from "react";
import { AgendaCalendario, type Consulta } from "@/components/agenda/AgendaCalendario";

// Mock de dados para demonstração
const MOCK_CONSULTAS: Consulta[] = [
  {
    id: "1",
    paciente: "Ana Paula Souza",
    tipo: "pre_natal",
    data_hora: new Date().toISOString().replace(/T\d{2}:\d{2}/, "T09:00"),
    duracao_min: 20,
    status: "confirmada",
    ig_prevista: "28s3d",
    motivo: "Consulta de rotina pré-natal",
  },
  {
    id: "2",
    paciente: "Carla Mendes",
    tipo: "ginecologica",
    data_hora: new Date().toISOString().replace(/T\d{2}:\d{2}/, "T10:00"),
    duracao_min: 30,
    status: "agendada",
    motivo: "Resultado de exames",
  },
  {
    id: "3",
    paciente: "Beatriz Lima",
    tipo: "urgencia",
    data_hora: new Date().toISOString().replace(/T\d{2}:\d{2}/, "T14:30"),
    duracao_min: 45,
    status: "em_atendimento",
    motivo: "Dor pélvica intensa",
  },
];

export default function AgendaPage() {
  const [consultas, setConsultas] = useState<Consulta[]>(MOCK_CONSULTAS);
  const [consultaDia, setConsultaDia] = useState<Consulta | null>(null);

  const hoje = new Date();
  const consultasHoje = consultas.filter(
    (c) => new Date(c.data_hora).toDateString() === hoje.toDateString()
  ).sort((a, b) => a.data_hora.localeCompare(b.data_hora));

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* Navbar */}
      <nav className="bg-slate-800 border-b border-slate-700 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <a href="/" className="text-slate-400 hover:text-white text-sm">← PEPMH2</a>
          <span className="text-slate-600">|</span>
          <h1 className="text-white font-semibold">📅 Agenda GO</h1>
        </div>
        <div className="text-slate-400 text-xs">
          {hoje.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
        </div>
      </nav>

      <div className="p-5 space-y-5">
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
          />

          {/* Lista do dia */}
          <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between">
              <h3 className="text-white font-medium text-sm">
                Hoje — {hoje.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
              </h3>
              <span className="text-xs text-slate-400">{consultasHoje.length} consultas</span>
            </div>
            <div className="divide-y divide-slate-700/50 max-h-[600px] overflow-y-auto">
              {consultasHoje.length === 0 && (
                <div className="p-6 text-center text-slate-500 text-sm">
                  Nenhuma consulta hoje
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
