"use client";

import { useState } from "react";
import { TegoSimulador } from "@/components/tego/TegoSimulador";
import { TegoCasoClinico } from "@/components/tego/TegoCasoClinico";
import { TegoFlashcards } from "@/components/tego/TegoFlashcards";
import { TegoResumo } from "@/components/tego/TegoResumo";
import { TegoDashboard } from "@/components/tego/TegoDashboard";

type Tab = "dashboard" | "simulador" | "casos" | "flashcards" | "resumos";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "dashboard",  label: "Dashboard",     icon: "📊" },
  { id: "simulador",  label: "Simulado",       icon: "📝" },
  { id: "casos",      label: "Casos Clínicos", icon: "🩺" },
  { id: "flashcards", label: "Flashcards",     icon: "🃏" },
  { id: "resumos",    label: "Resumos",        icon: "📚" },
];

export default function TegoPage() {
  const [tab, setTab] = useState<Tab>("dashboard");

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* Header */}
      <div className="bg-slate-800 border-b border-slate-700 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🎓</span>
            <div>
              <h1 className="text-xl font-bold text-white">TEGO — Preparação FEBRASGO</h1>
              <p className="text-slate-400 text-xs">IA adaptativa · Gemini 2.0 Flash · SM-2</p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-green-400">73%</div>
            <div className="text-xs text-slate-400">média geral</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-slate-800 border-b border-slate-700">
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
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Conteúdo */}
      <div className="max-w-7xl mx-auto p-6">
        {tab === "dashboard"  && <TegoDashboard />}
        {tab === "simulador"  && <TegoSimulador />}
        {tab === "casos"      && <TegoCasoClinico />}
        {tab === "flashcards" && <TegoFlashcards />}
        {tab === "resumos"    && <TegoResumo />}
      </div>
    </div>
  );
}
