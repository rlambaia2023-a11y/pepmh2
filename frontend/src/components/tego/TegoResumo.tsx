"use client";

import { useState } from "react";
import { tegoPost } from "@/lib/tego-api";

const AREAS = [
  { id: 1, nome: "Obstetrícia Normal" },     { id: 2, nome: "Obstetrícia Alto Risco" },
  { id: 3, nome: "Ginecologia Geral" },       { id: 4, nome: "GO Oncológica" },
  { id: 5, nome: "Reprodução Humana" },       { id: 6, nome: "Endocrinologia Ginecol." },
  { id: 7, nome: "Mastologia" },              { id: 8, nome: "Uroginecologia" },
  { id: 9, nome: "IST / Infecções" },         { id: 10, nome: "Contracepção" },
  { id: 11, nome: "Climatério" },             { id: 12, nome: "Medicina Fetal" },
];

export function TegoResumo() {
  const [areaId, setAreaId] = useState(4);
  const [topico, setTopico] = useState("");
  const [resumo, setResumo] = useState("");
  const [loading, setLoading] = useState(false);

  async function gerarResumo() {
    if (!topico.trim()) return;
    setLoading(true);
    setResumo("");
    try {
      const data = await tegoPost<{ resumo?: string }>("resumo", { area_id: areaId, topico });
      setResumo(data.resumo ?? "");
    } catch (e) {
      setResumo(`⚠️ ${e instanceof Error ? e.message : "Não foi possível carregar."}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 max-w-3xl">
      {/* Config */}
      <div className="bg-slate-800 rounded-xl border border-slate-700 p-5 flex gap-3 items-end flex-wrap">
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs text-slate-400 mb-1">Área</label>
          <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {AREAS.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </div>
        <div className="flex-[2] min-w-[200px]">
          <label className="block text-xs text-slate-400 mb-1">Tópico</label>
          <input value={topico} onChange={(e) => setTopico(e.target.value)}
            placeholder="ex: Câncer de colo uterino, HPV, Colposcopia..."
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <button onClick={gerarResumo} disabled={loading || !topico.trim()}
          className="bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap">
          {loading ? "⏳ Gerando..." : "📚 Gerar resumo"}
        </button>
      </div>

      {/* Resumo */}
      {loading && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-8 text-center">
          <div className="text-3xl animate-pulse mb-2">📖</div>
          <p className="text-slate-400 text-sm">Gemini 2.0 Flash compilando o resumo TEGO...</p>
        </div>
      )}

      {resumo && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-white">📚 {topico}</h3>
            <button onClick={() => navigator.clipboard.writeText(resumo)}
              className="text-xs text-slate-500 hover:text-slate-300 border border-slate-600 px-2 py-1 rounded">
              Copiar
            </button>
          </div>
          <div className="prose prose-sm prose-invert max-w-none">
            {resumo.split("\n").map((linha, i) => {
              if (linha.startsWith("## ")) return (
                <h3 key={i} className="text-indigo-400 font-semibold text-base mt-4 mb-2 flex items-center gap-2">
                  {linha.replace("## ", "")}
                </h3>
              );
              if (linha.startsWith("⚠️")) return (
                <p key={i} className="text-yellow-300 bg-yellow-900/20 border border-yellow-700/30 rounded px-3 py-1 text-sm font-medium my-1">
                  {linha}
                </p>
              );
              if (!linha.trim()) return <div key={i} className="h-1" />;
              return <p key={i} className="text-slate-300 text-sm leading-relaxed">{linha}</p>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}
