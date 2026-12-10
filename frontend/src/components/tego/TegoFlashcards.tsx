"use client";

import { useState } from "react";

const AREAS = [
  { id: 2, nome: "Obstetrícia Alto Risco" }, { id: 4, nome: "GO Oncológica" },
  { id: 3, nome: "Ginecologia Geral" },       { id: 5, nome: "Reprodução Humana" },
  { id: 7, nome: "Mastologia" },              { id: 8, nome: "Uroginecologia" },
];

type Card = { frente: string; verso: string };
type Qualidade = 1 | 2 | 3 | 4 | 5;

export function TegoFlashcards() {
  const [areaId, setAreaId] = useState(2);
  const [topico, setTopico] = useState("");
  const [cards, setCards] = useState<Card[]>([]);
  const [idx, setIdx] = useState(0);
  const [virado, setVirado] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fase, setFase] = useState<"config" | "estudo">("config");

  async function gerarCards() {
    if (!topico.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/tego/flashcards/gerar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area_id: areaId, topico, quantidade: 10 }),
      });
      const data = await res.json();

      // Parse do texto ---\nFRENTE: ...\nVERSO: ...\n---
      const raw: Card[] = [];
      const blocos = data.flashcards_raw.split("---").filter((b: string) => b.trim());
      for (const bloco of blocos) {
        const f = bloco.match(/FRENTE:\s*(.+?)(?=VERSO:|$)/s)?.[1]?.trim();
        const v = bloco.match(/VERSO:\s*(.+?)$/s)?.[1]?.trim();
        if (f && v) raw.push({ frente: f, verso: v });
      }

      setCards(raw);
      setIdx(0);
      setVirado(false);
      setFase("estudo");
    } finally {
      setLoading(false);
    }
  }

  async function responder(qualidade: Qualidade) {
    await fetch("/api/tego/flashcards/atualizar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intervalo_atual: 1, facilidade_atual: 2.5, qualidade }),
    });
    setVirado(false);
    if (idx + 1 >= cards.length) {
      setFase("config");
      setCards([]);
    } else {
      setIdx((i) => i + 1);
    }
  }

  const card = cards[idx];

  return (
    <div className="space-y-4">
      {fase === "config" && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6 max-w-md space-y-4">
          <h2 className="font-semibold text-white text-lg">🃏 Flashcards — SM-2</h2>
          <p className="text-slate-400 text-sm">Repetição espaçada adaptativa. Foque nas suas fraquezas.</p>

          <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {AREAS.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>

          <input value={topico} onChange={(e) => setTopico(e.target.value)}
            placeholder="Tópico (ex: Critérios de HELLP, Estadiamento FIGO...)"
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />

          <button onClick={gerarCards} disabled={loading || !topico.trim()}
            className="w-full bg-purple-600 hover:bg-purple-500 disabled:bg-slate-700 text-white py-2.5 rounded-lg font-medium text-sm">
            {loading ? "⏳ Gerando flashcards..." : "🃏 Gerar 10 flashcards"}
          </button>
        </div>
      )}

      {fase === "estudo" && card && (
        <div className="flex flex-col items-center space-y-5 max-w-2xl mx-auto">
          <div className="text-slate-400 text-sm">{idx + 1} / {cards.length}</div>

          {/* Card */}
          <div
            onClick={() => setVirado(!virado)}
            className={`w-full min-h-[220px] rounded-2xl border-2 cursor-pointer flex flex-col items-center justify-center p-8 text-center transition-all ${
              virado
                ? "bg-indigo-900/40 border-indigo-500"
                : "bg-slate-800 border-slate-600 hover:border-slate-500"
            }`}
          >
            <div className="text-xs text-slate-500 mb-3 uppercase tracking-widest">
              {virado ? "verso" : "frente — clique para revelar"}
            </div>
            <p className="text-white text-base leading-relaxed">
              {virado ? card.verso : card.frente}
            </p>
          </div>

          {/* Avaliação de qualidade */}
          {virado && (
            <div className="w-full space-y-2">
              <p className="text-slate-400 text-xs text-center">Como foi?</p>
              <div className="grid grid-cols-5 gap-2">
                {[
                  { q: 1 as Qualidade, label: "Errei", cor: "bg-red-700 hover:bg-red-600" },
                  { q: 2 as Qualidade, label: "Difícil", cor: "bg-orange-700 hover:bg-orange-600" },
                  { q: 3 as Qualidade, label: "Ok",     cor: "bg-yellow-700 hover:bg-yellow-600" },
                  { q: 4 as Qualidade, label: "Bom",    cor: "bg-green-700 hover:bg-green-600" },
                  { q: 5 as Qualidade, label: "Fácil",  cor: "bg-emerald-700 hover:bg-emerald-600" },
                ].map(({ q, label, cor }) => (
                  <button key={q} onClick={() => responder(q)}
                    className={`${cor} text-white py-2 rounded-lg text-xs font-medium transition-colors`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
