"use client";

const AREAS = [
  { id: 1,  nome: "Obstetrícia Normal",        sigla: "OBN", taxa: 82, total: 45 },
  { id: 2,  nome: "Obstetrícia Alto Risco",    sigla: "OAR", taxa: 68, total: 40 },
  { id: 3,  nome: "Ginecologia Geral",         sigla: "GIN", taxa: 75, total: 30 },
  { id: 4,  nome: "GO Oncológica",             sigla: "GOO", taxa: 55, total: 20 },
  { id: 5,  nome: "Reprodução Humana",         sigla: "RHA", taxa: 61, total: 16 },
  { id: 6,  nome: "Endocrinologia Ginecol.",   sigla: "END", taxa: 70, total: 12 },
  { id: 7,  nome: "Mastologia",               sigla: "MAS", taxa: 48, total: 10 },
  { id: 8,  nome: "Uroginecologia",           sigla: "URO", taxa: 42, total:  8 },
  { id: 9,  nome: "IST / Infecções",          sigla: "IST", taxa: 78, total:  8 },
  { id: 10, nome: "Contracepção",             sigla: "CON", taxa: 90, total:  6 },
  { id: 11, nome: "Climatério",               sigla: "CLI", taxa: 65, total:  6 },
  { id: 12, nome: "Medicina Fetal",           sigla: "MFE", taxa: 50, total:  4 },
];

function BarraTaxa({ taxa }: { taxa: number }) {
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

export function TegoDashboard() {
  const media = Math.round(AREAS.reduce((s, a) => s + a.taxa, 0) / AREAS.length);
  const criticas = AREAS.filter((a) => a.taxa < 60).map((a) => a.nome);
  const fortes = AREAS.filter((a) => a.taxa >= 75).map((a) => a.nome);

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Média geral",     value: `${media}%`,  cor: media >= 60 ? "text-green-400" : "text-red-400" },
          { label: "Questões feitas", value: "205",         cor: "text-blue-400" },
          { label: "Flashcards",      value: "48 hoje",     cor: "text-purple-400" },
          { label: "Dias até TEGO",   value: "87",          cor: "text-orange-400" },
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
          {AREAS.sort((a, b) => a.taxa - b.taxa).map((area) => (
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
            <p className="text-red-300 text-sm">Nenhuma área crítica 🎉</p>
          )}
        </div>
        <div className="bg-green-950/30 border border-green-800 rounded-xl p-4">
          <h4 className="text-green-400 font-semibold text-sm mb-2">✅ Pontos fortes (≥75%)</h4>
          <ul className="space-y-1">
            {fortes.map((a) => <li key={a} className="text-green-300 text-sm">• {a}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}
