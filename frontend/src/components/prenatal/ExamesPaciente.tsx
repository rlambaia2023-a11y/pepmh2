"use client";

import { useEffect, useState } from "react";
import { CampoData } from "@/components/CampoData";
import { Esqueleto } from "@/components/Esqueleto";
import { PacienteBusca } from "@/components/pacientes/PacienteBusca";
import { dataBR } from "@/lib/datas";
import type { PacienteEscolhida } from "@/lib/pacientes";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/tego-api";

type Exame = {
  id: string; tipo: string; nome: string; data_exame: string; resultado: string | null; observacoes: string | null;
};

const TIPOS: Record<string, string> = { laboratorial: "Laboratorial", ultrassom: "Ultrassom", outro: "Outro" };
const VAZIO = { tipo: "laboratorial", nome: "", data_exame: "", resultado: "", observacoes: "" };
const inputCls = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300";
const labelCls = "block text-xs font-medium text-slate-600 mb-1";
const msg = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao);

/** Exames registrados da paciente, do mais antigo ao mais recente. */
export function ExamesPaciente() {
  const [paciente, setPaciente] = useState<PacienteEscolhida>({ id: null, nome: "" });
  const [exames, setExames] = useState<Exame[] | null>(null);
  const [form, setForm] = useState<{ id: string | null; dados: typeof VAZIO } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [recarga, setRecarga] = useState(0);
  const pid = paciente.id;

  // Trocou a paciente: some tudo da anterior antes de buscar
  useEffect(() => { setExames(null); setForm(null); setErro(""); }, [pid]);
  useEffect(() => {
    if (!pid) return;
    let vale = true;                       // descarta resposta atrasada de outra paciente
    apiGet<{ exames: Exame[] }>(`/api/prenatal/exames?paciente_id=${pid}`)
      .then((r) => { if (vale) setExames(r.exames); })
      .catch((e) => { if (vale) setErro(msg(e, "Não foi possível carregar os exames.")); });
    return () => { vale = false; };
  }, [pid, recarga]);

  const muda = (k: keyof typeof VAZIO, v: string) => setForm((f) => f && { ...f, dados: { ...f.dados, [k]: v } });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !pid) return;
    if (!form.dados.data_exame) { setErro("Informe a data do exame em dd/mm/aaaa."); return; }
    setOcupado(true); setErro("");
    try {
      if (form.id) await apiPatch(`/api/prenatal/exames/${form.id}`, form.dados);
      else await apiPost("/api/prenatal/exames", { ...form.dados, paciente_id: pid });
      setForm(null); setRecarga((n) => n + 1);
    } catch (err) { setErro(msg(err, "Não foi possível salvar o exame.")); }
    finally { setOcupado(false); }
  }

  async function excluir(x: Exame) {
    if (!confirm(`Excluir o exame “${x.nome}” de ${dataBR(x.data_exame)}? Não dá para desfazer.`)) return;
    setOcupado(true); setErro("");
    try { await apiDelete(`/api/prenatal/exames/${x.id}`); setForm(null); setRecarga((n) => n + 1); }
    catch (err) { setErro(msg(err, "Não foi possível excluir o exame.")); }
    finally { setOcupado(false); }
  }

  return (
    <div className="bg-white rounded-2xl border border-pink-100 p-5 space-y-4">
      <div className="flex items-end gap-3 flex-wrap">
        <div className="flex-1 min-w-[240px]">
          <label htmlFor="ex-paciente" className={labelCls}>Paciente</label>
          <PacienteBusca id="ex-paciente" value={paciente} onChange={setPaciente} />
        </div>
        {pid && !form && (
          <button onClick={() => { setErro(""); setForm({ id: null, dados: VAZIO }); }}
            className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium">+ Registrar exame</button>
        )}
      </div>
      {!pid && <p className="text-sm text-slate-500">Escolha uma paciente cadastrada para ver e registrar os exames. Se ela ainda não tem ficha, cadastre pela própria busca.</p>}

      {form && (
        <form onSubmit={salvar} className="bg-pink-50/50 border border-pink-100 rounded-xl p-4 space-y-3">
          <h3 className="font-semibold text-slate-700 text-sm">{form.id ? "Editar exame" : "Novo exame"}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="ex-tipo" className={labelCls}>Tipo</label>
              <select id="ex-tipo" value={form.dados.tipo} onChange={(e) => muda("tipo", e.target.value)} className={inputCls}>
                {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ex-nome" className={labelCls}>Nome do exame</label>
              <input id="ex-nome" value={form.dados.nome} onChange={(e) => muda("nome", e.target.value)} required minLength={2} maxLength={200}
                placeholder="ex.: Hemograma" className={inputCls} />
            </div>
            <div>
              <label htmlFor="ex-data" className={labelCls}>Data do exame</label>
              <CampoData key={form.id ?? "novo"} id="ex-data" value={form.dados.data_exame} onChange={(iso) => muda("data_exame", iso)} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="ex-resultado" className={labelCls}>Resultado</label>
            <textarea id="ex-resultado" rows={3} maxLength={10000} value={form.dados.resultado} onChange={(e) => muda("resultado", e.target.value)} className={`${inputCls} resize-y`} />
          </div>
          <div>
            <label htmlFor="ex-obs" className={labelCls}>Observações</label>
            <textarea id="ex-obs" rows={2} maxLength={5000} value={form.dados.observacoes} onChange={(e) => muda("observacoes", e.target.value)} className={`${inputCls} resize-y`} />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => { setForm(null); setErro(""); }} className="px-4 py-2 rounded-lg text-sm text-slate-600 bg-slate-100 hover:bg-slate-200">Cancelar</button>
            <button type="submit" disabled={ocupado} className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300">
              {ocupado ? "Salvando…" : "Salvar exame"}
            </button>
          </div>
        </form>
      )}

      {erro && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{erro}</div>}
      {pid && exames === null && !erro && <Esqueleto linhas={2} />}
      {exames?.length === 0 && !form && <p className="text-sm text-slate-500">Nenhum exame registrado para esta paciente.</p>}

      {!!exames?.length && (
        <ul className="divide-y divide-slate-100" aria-label="Exames registrados">
          {exames.map((x) => (
            <li key={x.id} className="py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-slate-700">
                  <span className="text-slate-500">{dataBR(x.data_exame)}</span> · <strong>{x.nome}</strong>{" "}
                  <span className="text-xs bg-pink-100 text-pink-700 px-2 py-0.5 rounded-full">{TIPOS[x.tipo] ?? x.tipo}</span>
                </p>
                <p className="text-sm text-slate-700 whitespace-pre-line break-words mt-1">{x.resultado || "Sem resultado registrado."}</p>
                {x.observacoes && <p className="text-xs text-slate-500 whitespace-pre-line break-words mt-1">Obs.: {x.observacoes}</p>}
              </div>
              <div className="flex gap-2 shrink-0">
                <button disabled={ocupado} aria-label={`Editar ${x.nome}`} className="text-xs text-slate-600 border border-slate-200 hover:border-pink-300 rounded-lg px-2.5 py-1.5"
                  onClick={() => { setErro(""); setForm({ id: x.id, dados: { tipo: x.tipo, nome: x.nome, data_exame: x.data_exame, resultado: x.resultado ?? "", observacoes: x.observacoes ?? "" } }); }}>Editar</button>
                <button disabled={ocupado} aria-label={`Excluir ${x.nome}`} onClick={() => excluir(x)}
                  className="text-xs text-red-600 border border-red-200 hover:bg-red-50 rounded-lg px-2.5 py-1.5">Excluir</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
