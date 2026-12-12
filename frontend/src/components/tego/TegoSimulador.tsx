"use client";

import { useState } from "react";
import { tegoPost } from "@/lib/tego-api";

type QuestaoEstruturada = {
  enunciado: string;
  alternativas: Record<string, string>;
  gabarito: string;
  explicacao: string;
};

// Remove marcações de markdown que a IA às vezes coloca (**, __, #, >)
function limpar(l: string) {
  return l.replace(/\*\*|__/g, "").replace(/^\s*[#>]+\s*/, "").trim();
}

// Leitura tolerante do texto da IA (usada se o servidor não mandar a versão pronta)
function parsearQuestao(texto: string): QuestaoEstruturada {
  const r: QuestaoEstruturada = { enunciado: "", alternativas: {}, gabarito: "", explicacao: "" };
  let secao: "enunciado" | "explicacao" | null = null;
  const enun: string[] = [];
  const expl: string[] = [];
  for (const bruta of texto.split("\n")) {
    const l = limpar(bruta);
    if (!l) continue;
    const mAlt = l.match(/^\(?([A-E])\s*[).:\-–]\s*(.+)$/);
    const mGab = l.match(/^GABARITO\s*:?\s*\(?([A-E])\b/i);
    if (/^ENUNCIADO\s*:/i.test(l)) {
      secao = "enunciado";
      const resto = l.replace(/^ENUNCIADO\s*:/i, "").trim();
      if (resto) enun.push(resto);
    } else if (mGab) {
      r.gabarito = mGab[1].toUpperCase();
      secao = null;
    } else if (/^EXPLICA[ÇC][ÃA]O\s*:/i.test(l)) {
      secao = "explicacao";
      const resto = l.replace(/^EXPLICA[ÇC][ÃA]O\s*:/i, "").trim();
      if (resto) expl.push(resto);
    } else if (/^PALAVRAS-CHAVE\s*:/i.test(l)) {
      secao = null;
    } else if (mAlt && secao !== "explicacao") {
      r.alternativas[mAlt[1]] = mAlt[2].trim();
      secao = null;
    } else if (secao === "enunciado") {
      enun.push(l);
    } else if (secao === "explicacao") {
      expl.push(bruta.replace(/\*\*/g, ""));
    }
  }
  r.enunciado = enun.join(" ");
  r.explicacao = expl.join("\n").trim();
  return r;
}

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
  const [questao, setQuestao] = useState<QuestaoEstruturada | null>(null);
  const [erro, setErro] = useState("");
  const [meta, setMeta] = useState<{ questao_id?: string; area_id?: number; topico?: string; dificuldade?: string }>({});
  const [inicio, setInicio] = useState<number>(0);
  const [registro, setRegistro] = useState<{ distribuicao: Record<string, number>; total: number; salvo: boolean } | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [respostaSelecionada, setRespostaSelecionada] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function gerarQuestao() {
    if (!topico.trim()) return;
    setLoading(true);
    setQuestao(null);
    setErro("");
    try {
      const data = await tegoPost<{ questao?: string; estruturada?: QuestaoEstruturada; fonte?: string;
        questao_id?: string; area_id?: number; topico?: string; dificuldade?: string }>(
        "gerar-questao",
        { area_id: areaId, topico, dificuldade },
      );
      if (data.fonte === "unavailable") {
        throw new Error("O serviço de IA está fora do ar agora. Tente de novo em alguns minutos.");
      }
      const q = data.estruturada?.gabarito ? data.estruturada : parsearQuestao(data.questao ?? "");
      if (!q.enunciado || !q.gabarito || Object.keys(q.alternativas).length < 4) {
        throw new Error("A IA devolveu a questão incompleta. Clique em Gerar Questão de novo.");
      }
      setQuestao(q);
      setMeta({ questao_id: data.questao_id, area_id: data.area_id ?? areaId, topico: data.topico ?? topico, dificuldade: data.dificuldade ?? dificuldade });
      setInicio(Date.now());
      setRegistro(null);
      setFase("questao");
      setRespostaSelecionada(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar a questão.");
    } finally {
      setLoading(false);
    }
  }

  // Confere e grava a resposta no histórico (o gabarito oficial é conferido no servidor)
  async function verGabarito() {
    if (!respostaSelecionada || !questao) return;
    setConfirmando(true);
    try {
      const r = await tegoPost<{ correta: boolean; gabarito: string; distribuicao: Record<string, number>; total_respostas_questao: number }>(
        "resposta",
        {
          questao_id: meta.questao_id, area_id: meta.area_id, topico: meta.topico, dificuldade: meta.dificuldade,
          resposta: respostaSelecionada, gabarito: questao.gabarito,
          tempo_segundos: Math.round((Date.now() - inicio) / 1000),
        },
      );
      setRegistro({ distribuicao: r.distribuicao ?? {}, total: r.total_respostas_questao ?? 0, salvo: true });
      if (r.gabarito && r.gabarito !== questao.gabarito) setQuestao({ ...questao, gabarito: r.gabarito });
    } catch {
      setRegistro({ distribuicao: {}, total: 0, salvo: false });
    } finally {
      setConfirmando(false);
      setFase("gabarito");
    }
  }

  const enunciado = questao?.enunciado ?? "";
  const gabarito = questao?.gabarito ?? "";
  const explicacao = questao?.explicacao ?? "";
  const alternativas = Object.entries(questao?.alternativas ?? {}).sort(([x], [y]) => x.localeCompare(y));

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
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white py-2.5 rounded-lg font-medium text-sm transition-colors"
          >
            {loading ? "⏳ Gerando questão (pode levar até 1 minuto)..." : "✨ Gerar Questão"}
          </button>

          {erro && (
            <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-lg px-3 py-2">
              {erro}
            </div>
          )}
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
            {alternativas.map(([letra, texto]) => {
              return (
                <button
                  key={letra}
                  disabled={fase === "gabarito"}
                  onClick={() => setRespostaSelecionada(letra)}
                  className={`w-full text-left border rounded-lg px-4 py-3 text-sm transition-all ${corAlternativa(letra)}`}
                >
                  {letra}) {texto}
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
                onClick={verGabarito}
                disabled={!respostaSelecionada || confirmando}
                className="bg-green-600 hover:bg-green-500 disabled:bg-slate-700 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                {confirmando ? "Conferindo…" : "Ver gabarito"}
              </button>
            )}
            <button
              onClick={() => { setFase("config"); setQuestao(null); }}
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
              {registro && registro.total > 1 && (
                <p className="text-slate-400 text-xs mt-3">
                  Como a turma respondeu ({registro.total}):{" "}
                  {Object.entries(registro.distribuicao).sort(([a], [b]) => a.localeCompare(b)).map(([l, p]) => `${l} ${p}%`).join(" · ")}
                </p>
              )}
              {registro && !registro.salvo && (
                <p className="text-amber-400 text-xs mt-3">Não foi possível salvar esta resposta no seu histórico.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
