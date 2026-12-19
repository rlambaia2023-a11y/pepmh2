"use client";

import { useState } from "react";
import { CampoData } from "@/components/CampoData";
import { apiPatch, apiPost } from "@/lib/tego-api";
import { cpfBR, type Paciente } from "@/lib/pacientes";

const inputCls = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300";
const labelCls = "block text-xs font-medium text-slate-600 mb-1";

const OBSTETRICO = [["gestacoes", "G (gestações)"], ["partos", "P (partos)"], ["abortos", "A (abortos)"], ["cesareas", "C (cesáreas)"]] as const;
const TEXTOS = [["alergias", "Alergias"], ["comorbidades", "Comorbidades"], ["medicamentos", "Medicamentos em uso"], ["observacoes", "Observações"]] as const;

interface Props {
  paciente?: Paciente | null;
  onFechar: () => void;
  onSalva: (p: Paciente) => void;
}

export function PacienteModal({ paciente, onFechar, onSalva }: Props) {
  const inicial = (k: keyof Paciente) => String(paciente?.[k] ?? "");
  const [f, setF] = useState<Record<string, string>>(() => ({
    nome: inicial("nome"), cpf: cpfBR(paciente?.cpf), telefone: inicial("telefone"), email: inicial("email"),
    data_nascimento: inicial("data_nascimento"),
    ...Object.fromEntries([...OBSTETRICO, ...TEXTOS].map(([k]) => [k, inicial(k)])),
  }));
  const [dataOk, setDataOk] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const muda = (k: string) => (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!dataOk) { setErro("Confira a data de nascimento."); return; }
    setSalvando(true); setErro("");
    const dados: Record<string, unknown> = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
    for (const [k] of OBSTETRICO) dados[k] = f[k].trim() ? Number(f[k]) : null;
    try {
      const r = paciente
        ? await apiPatch<{ paciente: Paciente }>(`/api/pacientes/${paciente.id}`, dados)
        : await apiPost<{ paciente: Paciente }>("/api/pacientes/criar", dados);
      onSalva(r.paciente);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Ficha da paciente">
      <form onSubmit={salvar} className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-800 text-lg">{paciente ? "Editar paciente" : "Nova paciente"}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="text-slate-400 hover:text-slate-700 text-2xl">×</button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="pac-nome" className={labelCls}>Nome completo *</label>
            <input id="pac-nome" value={f.nome} onChange={muda("nome")} required minLength={2} maxLength={200} autoFocus className={inputCls} />
          </div>
          <div>
            <label htmlFor="pac-nasc" className={labelCls}>Data de nascimento</label>
            <CampoData id="pac-nasc" value={f.data_nascimento} className={inputCls}
              onChange={(iso, ok) => { setF((a) => ({ ...a, data_nascimento: iso })); setDataOk(ok); }} />
          </div>
          <div>
            <label htmlFor="pac-cpf" className={labelCls}>CPF (opcional)</label>
            <input id="pac-cpf" value={f.cpf} onChange={muda("cpf")} inputMode="numeric" maxLength={14} className={inputCls} />
          </div>
          <div>
            <label htmlFor="pac-tel" className={labelCls}>Telefone</label>
            <input id="pac-tel" value={f.telefone} onChange={muda("telefone")} inputMode="tel" maxLength={40} className={inputCls} />
          </div>
          <div>
            <label htmlFor="pac-email" className={labelCls}>E-mail</label>
            <input id="pac-email" type="email" value={f.email} onChange={muda("email")} maxLength={254} className={inputCls} />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {OBSTETRICO.map(([k, l]) => (
            <div key={k}>
              <label htmlFor={`pac-${k}`} className={labelCls}>{l}</label>
              <input id={`pac-${k}`} type="number" min={0} max={30} value={f[k]} onChange={muda(k)} className={inputCls} />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {TEXTOS.map(([k, l]) => (
            <div key={k}>
              <label htmlFor={`pac-${k}`} className={labelCls}>{l}</label>
              <textarea id={`pac-${k}`} rows={2} maxLength={2000} value={f[k]} onChange={muda(k)} className={`${inputCls} resize-y`} />
            </div>
          ))}
        </div>

        {erro && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{erro}</div>}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onFechar} className="px-4 py-2 rounded-lg text-sm text-slate-600 bg-slate-100 hover:bg-slate-200">Cancelar</button>
          <button type="submit" disabled={salvando} className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300">
            {salvando ? "Salvando…" : "Salvar ficha"}
          </button>
        </div>
      </form>
    </div>
  );
}
