"use client";

import { useState } from "react";

const AREAS = [
  { id: 1, nome: "Obstetrícia Normal" },
  { id: 2, nome: "Obstetrícia de Alto Risco" },
  { id: 3, nome: "Ginecologia Geral" },
  { id: 4, nome: "GO Oncológica" },
  { id: 5, nome: "Reprodução Humana" },
  { id: 6, nome: "Endocrinologia Ginecológica" },
  { id: 7, nome: "Mastologia" },
  { id: 8, nome: "Uroginecologia" },
  { id: 9, nome: "IST / Infecções" },
  { id: 10, nome: "Contracepção" },
  { id: 11, nome: "Climatério" },
  { id: 12, nome: "Medicina Fetal" },
];

type Fase = "config" | "questao" | "gabarito" | "resultado";

export function TegoSimulador() {
  const [fase, setFase] = useState<Fase>("config");
  const [areaId, setAreaId] = useState(2);
  const [topico, setTopico] = useState("");
  const [dificuldade, setDificuldade] = useState("medio");
  const [questao, setQuestao] = useState("");
  const [respostaSelecionada, setRespostaSelecionada] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function gerarQuestao() {
    if (!topico.trim()) return;
    setLoading(true);
    setQuestao("");
    try {
      const res = await fetch("/api/tego/gerar-questao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area_id: areaId, topico, dificuldade }),
      });
      const data = await res.json();
      setQuestao(data.questao);
      setFase("questao");
      setRespostaSelecionada(null);
    } finally {
      setLoading(false);
    }
  }

  // Parse da questão gerada pela IA
  const linhas = questao.split("\n").filter(Boolean);
  const alternativas = linhas.filter((l) => /^[A-E]\)/.test(l.trim()));
  const gabarito = linhas.find((l) => l.startsWith("GABARITO:"))?.replace("GABARITO:", "").trim();
  const explicacaoIdx = linhas.findIndex((l) => l.startsWith("EXPLICAÇÃO:"));
  const explicacao = explicacaoIdx >= 0
    ? linhas.slice(explicacaoIdx + 1).join("\n")
    : "";
  const enunciado = linhas
    .slice(
      linhas.findIndex((l) => l.startsWith("ENUNCIADO:")) + 1,
      linhas.findIndex((l) => /^A\)/.test(l.trim()))
    )
    .join(" ");

  const corAlternativa = (letra: string) => {
    if (fase !== "gabarito") {
      return respostaSelecionada === letra
        ? "bg-indigo-600 border-indigo-400 text-white"
        : "bg-slate-800 border-slate-600 text-slate-300 hover:border-indigo-400";
    }
    if (letra === gabarito) return "bg-green-800 border-green-500 text-green-100";
    if (letra === respostaSelecionada) return "bg-red-900 border-red-500 text-red-200";
    return "bg-slate-800 border-slate-700 text-slate-500";
  };

  return (
    <div className="space-y-5">
      {/* Configuração */}
      {fase === "config" && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6 max-w-xl space-y-4">
          <h2 className="font-semibold text-white text-lg">📝 Gerar Questão</h2>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Área</label>
            <select
              value={areaId}
              onChange={(e) => setAreaId(Number(e.target.value))}
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {AREAS.map((a) => (
                <option key={a.id} value={a.id}>{a.nome}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tópico específico</label>
            <input
              value={topico}
              onChange={(e) => setTopico(e.target.value)}
              placeholder="ex: Pré-eclâmpsia, Câncer de colo, RCIU..."
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Dificuldade</label>
            <div className="flex gap-2">
              {["facil", "medio", "dificil"].map((d) => (
                <button
                  key={d}
                  onClick={() => setDificuldade(d)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium capitalize transition-colors ${
                    dificuldade === d
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-700 text-slate-400 hover:bg-slate-600"
                  }`}
                >
                  {d === "facil" ? "🟢 Fácil" : d === "medio" ? "🟡 Médio" : "🔴 Difícil"}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={gerarQuestao}
            disabled={loading || !topico.trim()}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white py-2.5 rounded-lg font-medium text-sm transition-colors"
          >
            {loading ? "⏳ Gerando com MedGemma 2..." : "✨ Gerar Questão"}
          </button>
        </div>
      )}

      {/* Questão */}
      {(fase === "questao" || fase === "gabarito") && questao && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6 max-w-3xl space-y-5">
          {/* Enunciado */}
          <div className="bg-slate-900/50 rounded-lg p-4">
            <p className="text-slate-200 text-sm leading-relaxed">{enunciado}</p>
          </div>

          {/* Alternativas */}
          <div className="space-y-2">
            {alternativas.map((alt) => {
              const letra = alt.trim()[0];
              return (
                <button
                  key={letra}
                  disabled={fase === "gabarito"}
                  onClick={() => setRespostaSelecionada(letra)}
                  className={`w-full text-left border rounded-lg px-4 py-3 text-sm transition-all ${corAlternativa(letra)}`}
                >
                  {alt.trim()}
                  {fase === "gabarito" && letra === gabarito && " ✓"}
                  {fase === "gabarito" && letra === respostaSelecionada && letra !== gabarito && " ✗"}
                </button>
              );
            })}
          </div>

          {/* Ações */}
          <div className="flex gap-3">
            {fase === "questao" && (
              <button
                onClick={() => setFase("gabarito")}
                disabled={!respostaSelecionada}
                className="bg-green-600 hover:bg-green-500 disabled:bg-slate-700 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                Ver gabarito
              </button>
            )}
            <button
              onClick={() => { setFase("config"); setQuestao(""); }}
              className="bg-slate-700 hover:bg-slate-600 text-slate-300 px-5 py-2 rounded-lg text-sm transition-colors"
            >
              Nova questão
            </button>
          </div>

          {/* Explicação */}
          {fase === "gabarito" && (
            <div className="bg-slate-900/70 rounded-lg p-4 border-l-4 border-indigo-500">
              <div className="text-indigo-400 font-semibold text-sm mb-2">
                Gabarito: {gabarito}
                {respostaSelecionada === gabarito
                  ? " — ✅ Acertou!"
                  : ` — ❌ Você marcou ${respostaSelecionada}`}
              </div>
              <p className="text-slate-300 text-sm leading-relaxed whitespace-pre-line">{explicacao}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
