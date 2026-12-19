"use client";

import { useCallback, useEffect, useState } from "react";
import { PacienteModal } from "@/components/pacientes/PacienteModal";
import { apiGet, apiPatch } from "@/lib/tego-api";
import { cpfBR, dataBR, type Paciente } from "@/lib/pacientes";

type Evento = { origem: string; id: string; quando: string | null; tipo: string | null; resumo: string | null };

const ORIGEM: Record<string, string> = {
  prontuario: "📋 Prontuário", pre_natal: "🤰 Pré-natal", agenda: "📅 Agenda", teleconsulta: "📹 Teleconsulta",
};

const resumo = (p: Paciente) =>
  [p.data_nascimento && `${dataBR(p.data_nascimento)} (${p.idade} anos)`, cpfBR(p.cpf), p.telefone].filter(Boolean).join(" · ");

export default function PacientesPage() {
  const [lista, setLista] = useState<Paciente[] | null>(null);
  const [busca, setBusca] = useState("");
  const [arquivadas, setArquivadas] = useState(false);
  const [erro, setErro] = useState("");
  const [modal, setModal] = useState<{ paciente: Paciente | null } | null>(null);
  const [ficha, setFicha] = useState<{ paciente: Paciente; historico: Evento[] } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await apiGet<{ pacientes: Paciente[] }>(
        `/api/pacientes/lista?limite=200&arquivadas=${arquivadas}&busca=${encodeURIComponent(busca.trim())}`);
      setLista(r.pacientes ?? []); setErro("");
    } catch (e) { setLista([]); setErro(e instanceof Error ? e.message : "Erro ao carregar as pacientes."); }
  }, [busca, arquivadas]);
  useEffect(() => { const t = setTimeout(carregar, 250); return () => clearTimeout(t); }, [carregar]);

  async function abrir(id: string) {
    try { setFicha(await apiGet<{ paciente: Paciente; historico: Evento[] }>(`/api/pacientes/${id}`)); setErro(""); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao abrir a ficha."); }
  }

  async function arquivar(p: Paciente) {
    if (p.ativo && !confirm(`Arquivar a ficha de ${p.nome}? Nada é apagado e você pode reativar depois.`)) return;
    try { await apiPatch(`/api/pacientes/${p.id}`, { ativo: !p.ativo }); setFicha(null); await carregar(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível alterar."); }
  }

  const p = ficha?.paciente;
  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Pacientes</h1>
            <p className="text-slate-500 text-sm">Outros usuários do sistema não veem as fichas que você cadastrar.</p>
          </div>
          <button onClick={() => setModal({ paciente: null })}
            className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium">+ Nova paciente</button>
        </div>

        {erro && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{erro}</div>}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-4 flex-wrap">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF ou telefone" aria-label="Buscar pacientes"
              className="flex-1 min-w-[220px] border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-300" />
            <label className="text-sm text-slate-600 flex items-center gap-2">
              <input type="checkbox" checked={arquivadas} onChange={(e) => setArquivadas(e.target.checked)} /> Ver arquivadas
            </label>
          </div>
          {lista === null && <p className="text-sm text-slate-500">Carregando pacientes…</p>}
          {lista?.length === 0 && !erro && (
            <p className="text-sm text-slate-500 py-4 text-center">
              {busca.trim() ? "Nenhuma paciente encontrada com essa busca." : arquivadas ? "Nenhuma ficha arquivada." : "Nenhuma paciente cadastrada. Comece por “Nova paciente”."}
            </p>
          )}
          {lista?.map((x) => (
            <button key={x.id} onClick={() => abrir(x.id)} className="w-full text-left border border-slate-100 hover:border-pink-300 rounded-lg px-4 py-3">
              <strong className="text-slate-700 text-sm">{x.nome}</strong>
              <div className="text-xs text-slate-500 mt-0.5">{resumo(x) || "Ficha só com o nome"}</div>
            </button>
          ))}
          {lista?.length === 200 && <p className="text-xs text-slate-500 text-center">Mostrando as 200 primeiras. Use a busca para achar as demais.</p>}
        </div>
      </div>

      {p && !modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setFicha(null)} role="dialog" aria-modal="true" aria-label={`Ficha de ${p.nome}`}>
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-800 text-lg">{p.nome}</h2>
                <p className="text-xs text-slate-500">{[resumo(p), p.email].filter(Boolean).join(" · ")}</p>
              </div>
              <button onClick={() => setFicha(null)} aria-label="Fechar" className="text-slate-400 hover:text-slate-700 text-2xl">×</button>
            </div>
            <dl className="text-sm space-y-1 text-slate-700">
              {[p.gestacoes, p.partos, p.abortos, p.cesareas].some((n) => n !== null) && (
                <div><dt className="inline font-medium">Obstétrico: </dt><dd className="inline">G{p.gestacoes ?? "?"} P{p.partos ?? "?"} A{p.abortos ?? "?"} C{p.cesareas ?? "?"}</dd></div>
              )}
              {([["Alergias", p.alergias], ["Comorbidades", p.comorbidades], ["Medicamentos", p.medicamentos], ["Observações", p.observacoes]] as const)
                .filter(([, v]) => v).map(([l, v]) => <div key={l}><dt className="inline font-medium">{l}: </dt><dd className="inline whitespace-pre-line">{v}</dd></div>)}
            </dl>
            <div>
              <h3 className="text-sm font-semibold text-slate-600 mb-2">Atendimentos ligados a esta ficha</h3>
              {ficha!.historico.length === 0 && <p className="text-sm text-slate-500">Nenhum atendimento ainda.</p>}
              {ficha!.historico.map((h) => (
                <div key={h.origem + h.id} className="border-t border-slate-100 py-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-700">{ORIGEM[h.origem] ?? h.origem}{h.tipo ? ` · ${h.tipo.replace(/_/g, " ")}` : ""}</span>
                    <span className="text-xs text-slate-500">{h.quando ? new Date(h.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : ""}</span>
                  </div>
                  {h.resumo && <p className="text-xs text-slate-500 truncate">{h.resumo}</p>}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => arquivar(p)} className="px-4 py-2 rounded-lg text-sm text-slate-600 bg-slate-100 hover:bg-slate-200">{p.ativo ? "Arquivar" : "Reativar"}</button>
              <button onClick={() => setModal({ paciente: p })} className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-pink-600 hover:bg-pink-700">Editar ficha</button>
            </div>
          </div>
        </div>
      )}

      {modal && <PacienteModal paciente={modal.paciente} onFechar={() => setModal(null)}
        onSalva={(s) => { setModal(null); carregar(); abrir(s.id); }} />}
    </div>
  );
}
