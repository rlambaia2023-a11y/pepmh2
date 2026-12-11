"use client";

import { useState } from "react";

const AREAS = [
  { id: 1, nome: "Obstetrícia Normal" }, { id: 2, nome: "Obstetrícia Alto Risco" },
  { id: 3, nome: "Ginecologia Geral" },  { id: 4, nome: "GO Oncológica" },
  { id: 5, nome: "Reprodução Humana" },  { id: 9, nome: "IST / Infecções" },
];

type Msg = { role: "medico" | "preceptor"; content: string; ts: string };

export function TegoCasoClinico() {
  const [areaId, setAreaId] = useState(2);
  const [topico, setTopico] = useState("");
  const [apresentacao, setApresentacao] = useState("");
  const [chat, setChat] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [fase, setFase] = useState<"config" | "chat">("config");

  async function gerarCaso() {
    if (!topico.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/tego/caso/gerar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area_id: areaId, topico, dificuldade: "medio" }),
      });
      const data = await res.json();
      setApresentacao(data.caso);
      setChat([{ role: "preceptor", content: data.caso, ts: new Date().toISOString() }]);
      setFase("chat");
    } finally {
      setLoading(false);
    }
  }

  async function enviarResposta() {
    if (!input.trim()) return;
    const novaMsg: Msg = { role: "medico", content: input, ts: new Date().toISOString() };
    const novoChat = [...chat, novaMsg];
    setChat(novoChat);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/tego/caso/responder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apresentacao,
          historico_chat: novoChat.map((m) => ({ role: m.role, content: m.content })),
          resposta_medico: input,
        }),
      });
      const data = await res.json();
      setChat((c) => [...c, { role: "preceptor", content: data.resposta, ts: new Date().toISOString() }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {fase === "config" && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6 max-w-xl space-y-4">
          <h2 className="font-semibold text-white text-lg">🩺 Caso Clínico Interativo</h2>
          <p className="text-slate-400 text-sm">
            Gemini 2.0 Flash atua como preceptor — você raciocina, ele guia e corrige.
          </p>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Área</label>
            <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {AREAS.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tópico</label>
            <input value={topico} onChange={(e) => setTopico(e.target.value)}
              placeholder="ex: Eclâmpsia, Mioma uterino, HIV na gestação..."
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>

          <button onClick={gerarCaso} disabled={loading || !topico.trim()}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white py-2.5 rounded-lg font-medium text-sm">
            {loading ? "⏳ Gerando caso..." : "🩺 Iniciar caso clínico"}
          </button>
        </div>
      )}

      {fase === "chat" && (
        <div className="flex flex-col h-[600px] bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
          {/* Histórico */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chat.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === "medico" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-xl px-4 py-3 text-sm ${
                  msg.role === "medico"
                    ? "bg-indigo-700 text-white"
                    : "bg-slate-700 text-slate-200"
                }`}>
                  {msg.role === "preceptor" && (
                    <div className="text-xs text-slate-400 mb-1">🎓 Preceptor (Gemini 2.0 Flash)</div>
                  )}
                  <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-slate-700 rounded-xl px-4 py-3 text-sm text-slate-400 animate-pulse">
                  Preceptor digitando...
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <div className="border-t border-slate-700 p-3 flex gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarResposta(); } }}
              placeholder="Sua hipótese diagnóstica, conduta ou resposta..."
              rows={2}
              disabled={loading}
              className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button onClick={enviarResposta} disabled={loading || !input.trim()}
              className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white px-4 rounded-lg text-sm font-medium transition-colors self-end pb-2 h-10">
              →
            </button>
            <button onClick={() => { setFase("config"); setChat([]); setTopico(""); }}
              className="bg-slate-700 hover:bg-slate-600 text-slate-400 px-3 rounded-lg text-xs self-end h-10">
              Novo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
