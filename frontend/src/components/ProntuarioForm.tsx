"use client";

import { Campo } from "@/components/Campo";
import { useState } from "react";
import { PacienteBusca } from "@/components/pacientes/PacienteBusca";
import type { PacienteEscolhida } from "@/lib/pacientes";

const TIPOS_CONSULTA = [
  { value: "ginecologica", label: "Consulta Ginecológica" },
  { value: "pre_natal", label: "Pré-natal" },
  { value: "pos_parto", label: "Pós-parto" },
  { value: "urgencia", label: "Urgência GO" },
  { value: "retorno", label: "Retorno" },
  { value: "oncologia", label: "GO Oncológica" },
  { value: "reproducao_humana", label: "Reprodução Humana" },
];

interface Props {
  onSubmit: (dados: {
    texto: string;
    tipo: string;
    paciente: PacienteEscolhida;
    historico?: Record<string, unknown>;
  }) => void;
  loading: boolean;
}

export function ProntuarioForm({ onSubmit, loading }: Props) {
  const [texto, setTexto] = useState("");
  const [paciente, setPaciente] = useState<PacienteEscolhida>({ id: null, nome: "" });
  const [tipo, setTipo] = useState("ginecologica");
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [historico, setHistorico] = useState({
    idade: "",
    gestacoes: "",
    partos: "",
    abortos: "",
    cesareas: "",
    comorbidades: "",
    alergias: "",
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    onSubmit({
      texto,
      tipo,
      paciente,
      historico: mostrarHistorico
        ? {
            ...historico,
            comorbidades: historico.comorbidades
              ? historico.comorbidades.split(",").map((s) => s.trim())
              : [],
          }
        : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
      <h2 className="font-semibold text-slate-700 text-lg">📋 Relato Clínico</h2>

      <div>
        <label htmlFor="pront-paciente" className="block text-sm font-medium text-slate-600 mb-1">Paciente</label>
        <PacienteBusca id="pront-paciente" value={paciente} onChange={setPaciente} />
      </div>

      {/* Tipo de consulta */}
      <div>
        <label htmlFor="pront-tipo" className="block text-sm font-medium text-slate-600 mb-1">
          Tipo de consulta
        </label>
        <select id="pront-tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          {TIPOS_CONSULTA.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Texto livre */}
      <div>
        <label htmlFor="pront-texto" className="block text-sm font-medium text-slate-600 mb-1">
          Descreva o caso livremente
        </label>
        <textarea id="pront-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={8}
          placeholder="Ex: Paciente 28 anos, G1P0, 32 semanas de gestação. Queixa de cefaleia e edema de membros inferiores há 3 dias. PA 150/95 mmHg, proteinúria ++..."
          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-indigo-400"
        />
      </div>

      {/* Histórico da paciente (colapsável) */}
      <div>
        <button
          type="button"
          onClick={() => setMostrarHistorico(!mostrarHistorico)}
          className="text-sm text-indigo-600 hover:underline"
        >
          {mostrarHistorico ? "▲ Ocultar" : "▼ Adicionar"} dados da paciente
        </button>

        {mostrarHistorico && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Campo rotulo="Idade"><input
              value={historico.idade}
              onChange={(e) => setHistorico({ ...historico, idade: e.target.value })}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            /></Campo>
            <Campo rotulo="G (gestações)"><input
              value={historico.gestacoes}
              onChange={(e) => setHistorico({ ...historico, gestacoes: e.target.value })}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            /></Campo>
            <Campo rotulo="P (partos)"><input
              value={historico.partos}
              onChange={(e) => setHistorico({ ...historico, partos: e.target.value })}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            /></Campo>
            <Campo rotulo="A (abortos)"><input
              value={historico.abortos}
              onChange={(e) => setHistorico({ ...historico, abortos: e.target.value })}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            /></Campo>
            <Campo rotulo="Alergias" className="col-span-2"><input
              value={historico.alergias}
              onChange={(e) => setHistorico({ ...historico, alergias: e.target.value })}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            /></Campo>
            <Campo rotulo="Comorbidades (separadas por vírgula)" className="col-span-2"><input
              value={historico.comorbidades}
              onChange={(e) => setHistorico({ ...historico, comorbidades: e.target.value })}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            /></Campo>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={loading || !texto.trim()}
        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
      >
        {loading ? "⏳ Gerando SOAP..." : "✨ Gerar Prontuário com IA"}
      </button>
    </form>
  );
}
