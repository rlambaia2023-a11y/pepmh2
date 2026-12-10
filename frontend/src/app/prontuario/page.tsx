"use client";

import { useState } from "react";
import { ProntuarioForm } from "@/components/ProntuarioForm";
import { SoapViewer } from "@/components/SoapViewer";

export default function ProntuarioPage() {
  const [soap, setSoap] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fonte, setFonte] = useState<"ollama" | "vertex" | null>(null);

  async function gerarSoap(dados: {
    texto: string;
    tipo: string;
    historico?: Record<string, unknown>;
  }) {
    setLoading(true);
    setSoap(null);
    try {
      const res = await fetch("/api/ia/soap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texto_livre: dados.texto,
          tipo_consulta: dados.tipo,
          historico: dados.historico,
        }),
      });
      const json = await res.json();
      setSoap(json.soap);
      setFonte(json.fonte);
    } catch {
      setSoap("Erro ao conectar com a IA. Verifique o Ollama ou a conexão.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">PEPMH2</h1>
            <p className="text-slate-500 text-sm">
              Prontuário Inteligente — Ginecologia e Obstetrícia
            </p>
          </div>
          {fonte && (
            <span
              className={`text-xs px-3 py-1 rounded-full font-medium ${
                fonte === "ollama"
                  ? "bg-green-100 text-green-700"
                  : "bg-blue-100 text-blue-700"
              }`}
            >
              {fonte === "ollama" ? "🟢 IA Local (offline)" : "🔵 IA Cloud"}
            </span>
          )}
        </div>

        {/* Layout duas colunas */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ProntuarioForm onSubmit={gerarSoap} loading={loading} />
          <SoapViewer soap={soap} loading={loading} />
        </div>
      </div>
    </div>
  );
}
