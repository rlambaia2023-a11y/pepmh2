"use client";

import { useState } from "react";
import { CampoData } from "@/components/CampoData";
import { dataBR } from "@/lib/datas";

interface Props {
  onCalc: (dados: any) => void;
  igData: any;
}

export function IgCard({ onCalc, igData }: Props) {
  const [dum, setDum] = useState("");
  const [usgSemanas, setUsgSemanas] = useState("");
  const [usgDias, setUsgDias] = useState("");
  const [dataUsg, setDataUsg] = useState("");

  const [dumOk, setDumOk] = useState(true);
  const [usgOk, setUsgOk] = useState(true);
  const [erro, setErro] = useState("");

  function handleCalc() {
    // Data pela metade não pode ser ignorada em silêncio: a IG sairia só pelo outro dado
    if (!dumOk || !usgOk) { setErro(`Confira a ${dumOk ? "data da USG" : "DUM"}: use dd/mm/aaaa.`); return; }
    setErro("");
    onCalc({
      dum: dum || undefined,
      usg_semanas: usgSemanas ? parseInt(usgSemanas) : undefined,
      usg_dias: usgDias ? parseInt(usgDias) : 0,
      data_usg: dataUsg || undefined,
    });
  }

  const ig = igData?.ig_adotada;

  return (
    <div className="bg-white rounded-2xl border border-pink-100 p-5">
      <h3 className="font-semibold text-slate-700 mb-4">📅 Idade Gestacional e DPP</h3>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
        <div className="col-span-2 md:col-span-1">
          <label htmlFor="ig-dum" className="block text-xs text-slate-500 mb-1">DUM</label>
          <CampoData id="ig-dum" value={dum} onChange={(iso, ok) => { setDum(iso); setDumOk(ok); }}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">USG (semanas)</label>
          <input
            type="number"
            placeholder="ex: 12"
            value={usgSemanas}
            onChange={(e) => setUsgSemanas(e.target.value)}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">USG (dias)</label>
          <input
            type="number"
            placeholder="ex: 3"
            value={usgDias}
            onChange={(e) => setUsgDias(e.target.value)}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300"
          />
        </div>
        <div>
          <label htmlFor="ig-usg" className="block text-xs text-slate-500 mb-1">Data da USG</label>
          <CampoData id="ig-usg" value={dataUsg} onChange={(iso, ok) => { setDataUsg(iso); setUsgOk(ok); }}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300" />
        </div>
        <button
          onClick={handleCalc}
          className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          Calcular
        </button>
      </div>

      {erro && <p role="alert" className="text-xs text-red-600 mt-2">{erro}</p>}

      {ig && (
        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-pink-50 rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-pink-700">
              {ig.semanas}s{ig.dias}d
            </div>
            <div className="text-xs text-pink-500 mt-1">IG ({ig.trimestre}º trimestre)</div>
          </div>
          <div className="bg-purple-50 rounded-xl p-3 text-center">
            <div className="text-lg font-bold text-purple-700">
              {dataBR(ig.dpp)}
            </div>
            <div className="text-xs text-purple-500 mt-1">DPP</div>
          </div>
          <div className="bg-blue-50 rounded-xl p-3 text-center col-span-2">
            <div className="text-xs text-blue-600 font-medium">{igData.justificativa}</div>
            <div className="text-xs text-blue-400 mt-1">Critério FEBRASGO</div>
          </div>
        </div>
      )}
    </div>
  );
}
