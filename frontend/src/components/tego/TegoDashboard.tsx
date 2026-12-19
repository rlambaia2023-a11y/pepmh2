"use client";

import Link from "next/link";
import { Esqueleto } from "@/components/Esqueleto";
import type { Historico } from "@/lib/historico-types";

const SIGLAS: Record<number, string> = {
  1: "OBN", 2: "OAR", 3: "GIN", 4: "GOO", 5: "RHA", 6: "END",
  7: "MAS", 8: "URO", 9: "IST", 10: "CON", 11: "CLI", 12: "MFE",
};

function BarraTaxa({ taxa }: { taxa: number | null }) {
  if (taxa === null) {
    return (
      <div className="flex items-center gap-2 flex-1">
        <div className="flex-1 bg-slate-700 rounded-full h-2" />
        <span className="text-xs w-10 text-right text-slate-500">—</span>
      </div>
    );
  }
  const cor = taxa >= 70 ? "bg-green-500" : taxa >= 50 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2 flex-1">
      <div className="flex-1 bg-slate-700 rounded-full h-2">
        <div className={`h-2 rounded-full transition-all ${cor}`} style={{ width: `${taxa}%` }} />
      </div>
      <span className={`text-xs font-bold w-10 text-right ${
        taxa >= 70 ? "text-green-400" : taxa >= 50 ? "text-yellow-400" : "text-red-400"
      }`}>{taxa}%</span>
    </div>
  );
}

export function TegoDashboard({ hist, erro }: { hist: Historico | null; erro?: string }) {
  if (erro) {
    return <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-xl p-4">{erro}</div>;
  }
  if (!hist) {
    return <Esqueleto escuro cartoes={4} linhas={6} />;
  }
  const AREAS = hist.por_area.map((a) => ({
    id: a.area_id, nome: a.nome, sigla: SIGLAS[a.area_id] ?? "—", taxa: a.taxa, total: a.total,
  }));
  const media = hist.kpis.taxa;
  const estudadas = AREAS.filter((a) => a.taxa !== null && a.total >= 3);
  const criticas = estudadas.filter((a) => (a.taxa as number) < 60).map((a) => a.nome);
  const fortes = estudadas.filter((a) => (a.taxa as number) >= 75).map((a) => a.nome);
  const dias = hist.preferencias.dias_ate_prova;

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Média geral",     value: media !== null ? `${media}%` : "—", cor: media === null ? "text-slate-400" : media >= 60 ? "text-green-400" : "text-red-400" },
          { label: "Questões feitas", value: String(hist.kpis.questoes),         cor: "text-blue-400" },
          { label: "Flashcards",      value: `${hist.flashcards.pendentes_hoje} hoje`, cor: "text-purple-400" },
          { label: "Dias até TEGO",   value: dias !== null ? String(dias) : "definir", cor: "text-orange-400" },
        ].map((k) => (
          <div key={k.label} className="bg-slate-800 rounded-xl p-4 text-center border border-slate-700">
            <div className={`text-2xl font-bold ${k.cor}`}>{k.value}</div>
            <div className="text-xs text-slate-400 mt-1">{k.label}</div>
          </div>
        ))}
      </div>

      {/* Desempenho por área */}
      <div className="bg-slate-800 rounded-xl border border-slate-700 p-5">
        <h3 className="font-semibold text-white mb-4">📊 Desempenho por Área</h3>
        <div className="space-y-3">
          {[...AREAS].sort((a, b) => (a.taxa ?? 101) - (b.taxa ?? 101)).map((area) => (
            <div key={area.id} className="flex items-center gap-3">
              <span className="text-xs text-slate-400 w-10 text-right font-mono">{area.sigla}</span>
              <span className="text-sm text-slate-300 w-44 truncate">{area.nome}</span>
              <BarraTaxa taxa={area.taxa} />
              <span className="text-xs text-slate-500 w-16 text-right">{area.total} quest.</span>
            </div>
          ))}
        </div>
      </div>

      {/* Alertas de estudo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-red-950/40 border border-red-800 rounded-xl p-4">
          <h4 className="text-red-400 font-semibold text-sm mb-2">🚨 Áreas críticas (&lt;60%)</h4>
          {criticas.length ? (
            <ul className="space-y-1">
              {criticas.map((a) => <li key={a} className="text-red-300 text-sm">• {a}</li>)}
            </ul>
          ) : (
            <p className="text-red-300 text-sm">
              {estudadas.length ? "Nenhuma área crítica 🎉" : "Responda pelo menos 3 questões numa área para avaliar."}
            </p>
          )}
        </div>
        <div className="bg-green-950/30 border border-green-800 rounded-xl p-4">
          <h4 className="text-green-400 font-semibold text-sm mb-2">✅ Pontos fortes (≥75%)</h4>
          {fortes.length ? (
            <ul className="space-y-1">
              {fortes.map((a) => <li key={a} className="text-green-300 text-sm">• {a}</li>)}
            </ul>
          ) : (
            <p className="text-green-300 text-sm">Ainda sem área acima de 75%.</p>
          )}
        </div>
      </div>

      {/* Gineco x Obstetrícia — regra da prova: mínimo 60% em cada */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(["ginecologia", "obstetricia"] as const).map((k) => {
          const g = hist.grandes_areas[k];
          return (
            <div key={k} className="bg-slate-800 rounded-xl border border-slate-700 p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-white">{k === "ginecologia" ? "Ginecologia" : "Obstetrícia"}</span>
                <span className="text-xs text-slate-400">{g.total} questões · meta 60%</span>
              </div>
              <BarraTaxa taxa={g.taxa} />
            </div>
          );
        })}
      </div>

      <div className="text-center">
        <Link href="/historico" className="text-indigo-300 hover:text-indigo-200 text-sm underline">
          Ver histórico completo →
        </Link>
      </div>
    </div>
  );
}
