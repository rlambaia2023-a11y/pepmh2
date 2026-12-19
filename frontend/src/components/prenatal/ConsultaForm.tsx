"use client";

import { useEffect, useState } from "react";
import { PacienteBusca } from "@/components/pacientes/PacienteBusca";
import type { PacienteEscolhida } from "@/lib/pacientes";

interface Props {
  onSubmit: (dados: any) => void;
  loading: boolean;
  igSemanas?: number;
  igDias?: number;
}

export function ConsultaForm({ onSubmit, loading, igSemanas, igDias }: Props) {
  const [texto, setTexto] = useState("");
  const [paciente, setPaciente] = useState<PacienteEscolhida>({ id: null, nome: "" });
  const [semanas, setSemanas] = useState(igSemanas?.toString() ?? "");
  const [dias, setDias] = useState(igDias?.toString() ?? "0");
  // A IG calculada no topo preenche o formulário
  useEffect(() => {
    if (igSemanas === undefined) return;
    setSemanas(String(igSemanas)); setDias(String(igDias ?? 0));
  }, [igSemanas, igDias]);
  const [vitais, setVitais] = useState({
    paSistolica: "", paDiastolica: "", bcf: "",
    pesoAtual: "", pesoAnterior: "", au: "",
    movimentacao: "presente", edema: "ausente",
  });
  const [lab, setLab] = useState({
    hb: "", glicemia: "", ttgo2h: "", tsh: "", proteinuria: "", ila: "", colo: "",
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    onSubmit({
      paciente_id: paciente.id,
      paciente_nome: paciente.nome.trim() || undefined,
      texto_livre: texto,
      ig_semanas: parseInt(semanas) || 0,
      ig_dias: parseInt(dias) || 0,
      pa_sistolica: vitais.paSistolica ? parseInt(vitais.paSistolica) : undefined,
      pa_diastolica: vitais.paDiastolica ? parseInt(vitais.paDiastolica) : undefined,
      bcf: vitais.bcf ? parseInt(vitais.bcf) : undefined,
      peso_atual: vitais.pesoAtual ? parseFloat(vitais.pesoAtual) : undefined,
      peso_anterior: vitais.pesoAnterior ? parseFloat(vitais.pesoAnterior) : undefined,
      movimentacao: vitais.movimentacao,
      edema: vitais.edema,
      hb: lab.hb ? parseFloat(lab.hb) : undefined,
      glicemia_jejum: lab.glicemia ? parseFloat(lab.glicemia) : undefined,
      ttgo_2h: lab.ttgo2h ? parseFloat(lab.ttgo2h) : undefined,
      tsh: lab.tsh ? parseFloat(lab.tsh) : undefined,
      proteinuria: lab.proteinuria ? parseFloat(lab.proteinuria) : undefined,
      ila: lab.ila ? parseFloat(lab.ila) : undefined,
      colo_mm: lab.colo ? parseInt(lab.colo) : undefined,
    });
  }

  const inputCls = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300";

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-pink-100 p-5 space-y-4">
      <h2 className="font-semibold text-slate-700 text-lg">📋 Consulta Pré-natal</h2>

      <div>
        <label htmlFor="pn-paciente" className="block text-xs text-slate-500 mb-1">Paciente</label>
        <PacienteBusca id="pn-paciente" value={paciente} onChange={setPaciente} />
      </div>

      {/* IG */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-500 mb-1">IG — Semanas</label>
          <input type="number" value={semanas} onChange={(e) => setSemanas(e.target.value)} className={inputCls} placeholder="28" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">IG — Dias</label>
          <input type="number" value={dias} onChange={(e) => setDias(e.target.value)} className={inputCls} placeholder="3" />
        </div>
      </div>

      {/* Texto livre */}
      <div>
        <label className="block text-xs text-slate-500 mb-1">Relato da consulta</label>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={5}
          placeholder="Ex: Gestante refere contrações irregulares. Sem sangramento. Movimentos fetais presentes..."
          className={`${inputCls} resize-none`}
        />
      </div>

      {/* Vitais */}
      <details className="group">
        <summary className="text-sm text-pink-600 cursor-pointer hover:underline list-none">
          ▼ Sinais vitais e exame físico
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <input placeholder="PA sistólica" value={vitais.paSistolica}
            onChange={(e) => setVitais({...vitais, paSistolica: e.target.value})} className={inputCls} />
          <input placeholder="PA diastólica" value={vitais.paDiastolica}
            onChange={(e) => setVitais({...vitais, paDiastolica: e.target.value})} className={inputCls} />
          <input placeholder="BCF (bpm)" value={vitais.bcf}
            onChange={(e) => setVitais({...vitais, bcf: e.target.value})} className={inputCls} />
          <input placeholder="AU (cm)" value={vitais.au}
            onChange={(e) => setVitais({...vitais, au: e.target.value})} className={inputCls} />
          <input placeholder="Peso atual (kg)" value={vitais.pesoAtual}
            onChange={(e) => setVitais({...vitais, pesoAtual: e.target.value})} className={inputCls} />
          <input placeholder="Peso anterior (kg)" value={vitais.pesoAnterior}
            onChange={(e) => setVitais({...vitais, pesoAnterior: e.target.value})} className={inputCls} />
          <select value={vitais.movimentacao}
            onChange={(e) => setVitais({...vitais, movimentacao: e.target.value})} className={inputCls}>
            <option value="presente">Movimentação: presente</option>
            <option value="diminuida">Movimentação: diminuída</option>
            <option value="ausente">Movimentação: ausente</option>
          </select>
          <select value={vitais.edema}
            onChange={(e) => setVitais({...vitais, edema: e.target.value})} className={inputCls}>
            <option value="ausente">Edema: ausente</option>
            <option value="+/4+">Edema: +/4+</option>
            <option value="++/4+">Edema: ++/4+</option>
            <option value="+++/4+">Edema: +++/4+</option>
          </select>
        </div>
      </details>

      {/* Labs */}
      <details className="group">
        <summary className="text-sm text-pink-600 cursor-pointer hover:underline list-none">
          ▼ Resultados laboratoriais e USG
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <input placeholder="Hb (g/dL)" value={lab.hb}
            onChange={(e) => setLab({...lab, hb: e.target.value})} className={inputCls} />
          <input placeholder="Glicemia jejum" value={lab.glicemia}
            onChange={(e) => setLab({...lab, glicemia: e.target.value})} className={inputCls} />
          <input placeholder="TTGO 2h" value={lab.ttgo2h}
            onChange={(e) => setLab({...lab, ttgo2h: e.target.value})} className={inputCls} />
          <input placeholder="TSH (mU/L)" value={lab.tsh}
            onChange={(e) => setLab({...lab, tsh: e.target.value})} className={inputCls} />
          <input placeholder="Proteinúria 24h (mg)" value={lab.proteinuria}
            onChange={(e) => setLab({...lab, proteinuria: e.target.value})} className={inputCls} />
          <input placeholder="ILA (cm)" value={lab.ila}
            onChange={(e) => setLab({...lab, ila: e.target.value})} className={inputCls} />
          <input placeholder="Colo uterino (mm)" value={lab.colo}
            onChange={(e) => setLab({...lab, colo: e.target.value})} className={inputCls} />
        </div>
      </details>

      <button
        type="submit"
        disabled={loading || !texto.trim()}
        className="w-full bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
      >
        {loading ? "⏳ Analisando com Gemini..." : "✨ Gerar prontuário pré-natal"}
      </button>
    </form>
  );
}
