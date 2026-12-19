"use client";

import { useState } from "react";
import { apiPost } from "@/lib/tego-api";
import { IgCard } from "@/components/prenatal/IgCard";
import { ConsultaForm } from "@/components/prenatal/ConsultaForm";
import { AlertasPanel } from "@/components/prenatal/AlertasPanel";
import { SoapViewer } from "@/components/SoapViewer";
import { PrimeiraPaciente } from "@/components/pacientes/PrimeiraPaciente";
import { ExamesPaciente } from "@/components/prenatal/ExamesPaciente";
import { CalculadorasPanel } from "@/components/prenatal/CalculadorasPanel";

export default function PreNatalPage() {
  const [igData, setIgData] = useState<any>(null);
  const [consulta, setConsulta] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"consulta" | "exames" | "calculadoras">("consulta");
  const [erro, setErro] = useState("");

  const limpar = (e: unknown, padrao: string) =>
    (e instanceof Error ? e.message : padrao).replace("Não foi possível carregar: ", "");

  async function calcularIg(dados: any) {
    setErro("");
    try {
      setIgData(await apiPost("/api/prenatal/ig-dpp", dados));
    } catch (e) {
      setIgData(null);
      setErro(limpar(e, "Não foi possível calcular a idade gestacional."));
    }
  }

  async function registrarConsulta(dados: any) {
    setLoading(true);
    setConsulta(null);
    setErro("");
    try {
      const r = await apiPost<{ gravada?: boolean }>("/api/prenatal/consulta", dados);
      setConsulta(r);
      if (!r.gravada) setErro("A consulta foi analisada, mas NÃO foi gravada. Copie o texto e tente de novo.");
    } catch (e) {
      setErro(limpar(e, "Não foi possível registrar a consulta."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-pink-50/30 p-6">
      <div className="max-w-7xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex items-center gap-3">
          <span className="text-3xl">🤰</span>
          <div>
            <h1 className="text-2xl font-bold text-pink-800">Pré-natal</h1>
            <p className="text-pink-500 text-sm">TEGO AprovaIA — Use seu tempo a seu favor</p>
          </div>
        </div>

        {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{erro}</div>}

        <PrimeiraPaciente texto="Com a ficha, a consulta e os exames do pré-natal ficam ligados à paciente." />

        {/* IG Card topo */}
        <IgCard onCalc={calcularIg} igData={igData} />

        {/* Tabs */}
        <div className="flex gap-2 border-b border-pink-100">
          {(["consulta", "exames", "calculadoras"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`pb-2 px-4 text-sm font-medium capitalize transition-colors ${
                tab === t
                  ? "border-b-2 border-pink-500 text-pink-700"
                  : "text-slate-400 hover:text-slate-600"
              }`}
            >
              {{ consulta: "📋 Consulta", exames: "🧪 Exames", calculadoras: "🧮 Calculadoras" }[t]}
            </button>
          ))}
        </div>

        {/* As abas só ficam escondidas: ir à calculadora não apaga a consulta digitada */}
        <div hidden={tab !== "consulta"}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ConsultaForm
              onSubmit={registrarConsulta}
              loading={loading}
              igSemanas={igData?.ig_adotada?.semanas}
              igDias={igData?.ig_adotada?.dias}
            />
            <div className="space-y-4">
              {consulta?.alertas?.length > 0 && (
                <AlertasPanel alertas={consulta.alertas} />
              )}
              {consulta?.gravada && <p className="text-sm text-green-700">✓ Consulta gravada.</p>}
              <SoapViewer soap={consulta?.soap ?? null} loading={loading} />
            </div>
          </div>
        </div>

        <div hidden={tab !== "exames"} className="space-y-5">
          <ExamesPaciente />
          {igData && <ExamesPanel igSemanas={igData.ig_adotada.semanas} />}
        </div>

        <div hidden={tab !== "calculadoras"}><CalculadorasPanel /></div>
      </div>
    </div>
  );
}

function ExamesPanel({ igSemanas }: { igSemanas: number }) {
  const [resultado, setResultado] = useState("");
  const [loading, setLoading] = useState(false);

  async function buscar() {
    setLoading(true);
    try {
      const data = await apiPost<{ resultado: string }>("/api/prenatal/exames-indicados", { ig_semanas: igSemanas });
      setResultado(data.resultado);
    } catch (e) {
      setResultado(e instanceof Error ? `⚠️ ${e.message}` : "⚠️ Erro ao consultar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-pink-100 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-700">🧪 Exames indicados para {igSemanas} semanas</h3>
        <button
          onClick={buscar}
          disabled={loading}
          className="bg-pink-600 hover:bg-pink-700 text-white text-sm px-4 py-2 rounded-lg disabled:bg-slate-300"
        >
          {loading ? "Consultando IA..." : "Consultar protocolo"}
        </button>
      </div>
      {resultado && (
        <div className="prose prose-sm max-w-none text-slate-700 whitespace-pre-line">
          {resultado}
        </div>
      )}
    </div>
  );
}
