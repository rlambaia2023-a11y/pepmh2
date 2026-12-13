"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/lib/tego-api";
import type { Historico } from "@/lib/historico-types";
import { TegoSimulador } from "@/components/tego/TegoSimulador";
import { TegoCasoClinico } from "@/components/tego/TegoCasoClinico";
import { TegoFlashcards } from "@/components/tego/TegoFlashcards";
import { TegoResumo } from "@/components/tego/TegoResumo";
import { TegoDashboard } from "@/components/tego/TegoDashboard";
import { TegoSimuladoCompleto } from "@/components/tego/TegoSimuladoCompleto";
import { TegoCronograma, type DestinoCronograma } from "@/components/tego/TegoCronograma";
import { useRouter } from "next/navigation";

type Tab = "dashboard" | "cronograma" | "simulador" | "casos" | "flashcards" | "resumos";

const TABS: { id: Tab; label: string; emoji: string; svg: React.ReactNode }[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    emoji: "📊",
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
        <rect x="3" y="3" width="7" height="7" rx="1"/>
        <rect x="14" y="3" width="7" height="7" rx="1"/>
        <rect x="3" y="14" width="7" height="7" rx="1"/>
        <rect x="14" y="14" width="7" height="7" rx="1"/>
      </svg>
    ),
  },
  {
    id: "cronograma",
    label: "Plano",
    emoji: "🗓️",
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
        <rect x="3" y="4" width="18" height="18" rx="2"/>
        <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
        <line x1="3" y1="10" x2="21" y2="10"/><polyline points="8 15 11 18 16 13"/>
      </svg>
    ),
  },
  {
    id: "simulador",
    label: "Simulado",
    emoji: "📝",
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
        <polyline points="10 9 9 9 8 9"/>
      </svg>
    ),
  },
  {
    id: "casos",
    label: "Casos",
    emoji: "🩺",
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
        <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
      </svg>
    ),
  },
  {
    id: "flashcards",
    label: "Flashcards",
    emoji: "🃏",
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
        <rect x="2" y="5" width="20" height="14" rx="2"/>
        <line x1="2" y1="10" x2="22" y2="10"/>
      </svg>
    ),
  },
  {
    id: "resumos",
    label: "Resumos",
    emoji: "📚",
    svg: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
      </svg>
    ),
  },
];

export default function TegoPage() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [hist, setHist] = useState<Historico | null>(null);
  const [modoSimulado, setModoSimulado] = useState<"avulsa" | "completo">("avulsa");
  const [qtdSimulado, setQtdSimulado] = useState<number>(120);
  const router = useRouter();

  // Atalhos do cronograma para a aba certa
  function irPara(destino: DestinoCronograma) {
    if (destino === "historico") { router.push("/historico"); return; }
    if (destino === "simulado") { setModoSimulado("completo"); setTab("simulador"); }
    else if (destino === "questoes") { setModoSimulado("avulsa"); setTab("simulador"); }
    else if (destino === "flashcards") setTab("flashcards");
    else if (destino === "estudo") setTab("resumos");
    window.scrollTo({ top: 0 });
  }
  const [erroHist, setErroHist] = useState("");

  // Dados reais do aluno (antes o painel mostrava números fixos)
  const carregarHist = useCallback(() => {
    apiGet<Historico>("/api/historico/me")
      .then((h) => { setHist(h); setErroHist(""); })
      .catch((e) => setErroHist(e instanceof Error ? e.message : "Erro ao carregar o desempenho."));
  }, []);
  useEffect(() => { carregarHist(); }, [carregarHist]);
  useEffect(() => { if (tab === "dashboard") carregarHist(); }, [tab, carregarHist]);

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="bg-slate-800 border-b border-slate-700 px-4 py-3 flex-shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🎓</span>
            <div>
              <h1 className="text-base sm:text-xl font-bold text-white leading-tight">
                TEGO — Preparação FEBRASGO
              </h1>
              <p className="text-slate-400 text-xs hidden sm:block">
                IA adaptativa · Gemini 2.0 Flash · SM-2
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className={`text-xl sm:text-2xl font-bold ${
              hist?.kpis.taxa == null ? "text-slate-400" : hist.kpis.taxa >= 60 ? "text-green-400" : "text-red-400"
            }`}>{hist?.kpis.taxa != null ? `${hist.kpis.taxa}%` : "—"}</div>
            <div className="text-xs text-slate-400">média</div>
          </div>
        </div>
      </div>

      {/* ── Tabs desktop (oculto no mobile) ────────────────────────── */}
      <div className="hidden sm:block bg-slate-800 border-b border-slate-700 flex-shrink-0">
        <div className="max-w-7xl mx-auto px-6 flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-3 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                tab === t.id
                  ? "text-white border-b-2 border-indigo-400"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>{t.emoji}</span>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Conteúdo ───────────────────────────────────────────────── */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 pb-24 sm:pb-6">
        {tab === "dashboard"  && <TegoDashboard hist={hist} erro={erroHist} />}
        {tab === "cronograma" && <TegoCronograma onIr={irPara} />}
        {tab === "simulador"  && (
          <div className="space-y-4">
            {/* Escolha de quantas questões gerar: 1 (avulsa) ou simulado de 10 a 120 */}
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-3 space-y-2">
              <p className="text-slate-300 text-sm font-medium">Quantas questões gerar?</p>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2" role="radiogroup" aria-label="Quantidade de questões">
                {([1, 10, 20, 30, 40, 60, 90, 120] as const).map((q) => {
                  const ativo = q === 1 ? modoSimulado === "avulsa" : modoSimulado === "completo" && qtdSimulado === q;
                  return (
                    <button key={q} type="button" role="radio" aria-checked={ativo}
                      onClick={() => { if (q === 1) setModoSimulado("avulsa"); else { setQtdSimulado(q); setModoSimulado("completo"); } }}
                      className={`py-2 rounded-lg text-sm font-semibold border transition-colors ${ativo
                        ? "bg-indigo-600 border-indigo-400 text-white" : "bg-slate-900/40 border-slate-600 text-slate-300 hover:border-indigo-400"}`}>
                      {q === 1 ? "1 avulsa" : q}
                    </button>
                  );
                })}
              </div>
              <p className="text-slate-500 text-xs">
                {modoSimulado === "avulsa" ? "Uma questão por vez, na área e dificuldade que você escolher."
                  : `Simulado de ${qtdSimulado}: ${qtdSimulado / 2} de Ginecologia + ${qtdSimulado / 2} de Obstetrícia.`}
              </p>
            </div>
            {modoSimulado === "avulsa" ? <TegoSimulador /> : <TegoSimuladoCompleto quantidadeInicial={qtdSimulado} />}
          </div>
        )}
        {tab === "casos"      && <TegoCasoClinico />}
        {tab === "flashcards" && <TegoFlashcards />}
        {tab === "resumos"    && <TegoResumo />}
      </div>

      {/* ── Bottom nav bar (mobile only) ───────────────────────────── */}
      <nav
        className="sm:hidden fixed bottom-0 left-0 right-0 z-50
                   bg-slate-800 border-t border-slate-700
                   flex items-stretch"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 min-w-0"
              aria-label={t.label}
            >
              <span
                className={`transition-colors ${
                  active ? "text-indigo-400" : "text-slate-400"
                }`}
              >
                {t.svg}
              </span>
              <span
                className={`text-[10px] font-medium leading-tight truncate w-full text-center transition-colors ${
                  active ? "text-indigo-300" : "text-slate-500"
                }`}
              >
                {t.label}
              </span>
              {active && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-indigo-400 rounded-full" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
