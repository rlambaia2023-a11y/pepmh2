"use client";

import { Campo } from "@/components/Campo";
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
          <label htmlFor="pn-sem" className="block text-xs text-slate-500 mb-1">IG (semanas)</label>
          <input id="pn-sem" type="number" value={semanas} onChange={(e) => setSemanas(e.target.value)} className={inputCls} placeholder="28" />
        </div>
        <div>
          <label htmlFor="pn-dias" className="block text-xs text-slate-500 mb-1">IG (dias)</label>
          <input id="pn-dias" type="number" value={dias} onChange={(e) => setDias(e.target.value)} className={inputCls} placeholder="3" />
        </div>
      </div>

      {/* Texto livre */}
      <div>
        <label htmlFor="pn-relato" className="block text-xs text-slate-500 mb-1">Relato da consulta</label>
        <textarea id="pn-relato"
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
          <Campo rotulo="PA sistólica"><input value={vitais.paSistolica}
            onChange={(e) => setVitais({...vitais, paSistolica: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="PA diastólica"><input value={vitais.paDiastolica}
            onChange={(e) => setVitais({...vitais, paDiastolica: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="BCF (bpm)"><input value={vitais.bcf}
            onChange={(e) => setVitais({...vitais, bcf: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="AU (cm)"><input value={vitais.au}
            onChange={(e) => setVitais({...vitais, au: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="Peso atual (kg)"><input value={vitais.pesoAtual}
            onChange={(e) => setVitais({...vitais, pesoAtual: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="Peso anterior (kg)"><input value={vitais.pesoAnterior}
            onChange={(e) => setVitais({...vitais, pesoAnterior: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="Movimentação fetal"><select value={vitais.movimentacao}
            onChange={(e) => setVitais({...vitais, movimentacao: e.target.value})} className={inputCls}>
            <option value="presente">presente</option>
            <option value="diminuida">diminuída</option>
            <option value="ausente">ausente</option>
          </select></Campo>
          <Campo rotulo="Edema"><select value={vitais.edema}
            onChange={(e) => setVitais({...vitais, edema: e.target.value})} className={inputCls}>
            <option value="ausente">ausente</option>
            <option value="+/4+">+/4+</option>
            <option value="++/4+">++/4+</option>
            <option value="+++/4+">+++/4+</option>
          </select></Campo>
        </div>
      </details>

      {/* Labs */}
      <details className="group">
        <summary className="text-sm text-pink-600 cursor-pointer hover:underline list-none">
          ▼ Resultados laboratoriais e USG
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Campo rotulo="Hb (g/dL)"><input value={lab.hb}
            onChange={(e) => setLab({...lab, hb: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="Glicemia jejum"><input value={lab.glicemia}
            onChange={(e) => setLab({...lab, glicemia: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="TTGO 2h"><input value={lab.ttgo2h}
            onChange={(e) => setLab({...lab, ttgo2h: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="TSH (mU/L)"><input value={lab.tsh}
            onChange={(e) => setLab({...lab, tsh: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="Proteinúria 24h (mg)"><input value={lab.proteinuria}
            onChange={(e) => setLab({...lab, proteinuria: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="ILA (cm)"><input value={lab.ila}
            onChange={(e) => setLab({...lab, ila: e.target.value})} className={inputCls} /></Campo>
          <Campo rotulo="Colo uterino (mm)"><input value={lab.colo}
            onChange={(e) => setLab({...lab, colo: e.target.value})} className={inputCls} /></Campo>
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
