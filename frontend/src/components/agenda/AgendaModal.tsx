"use client";

import { useState, useEffect } from "react";
import { CampoData, CampoHora } from "@/components/CampoData";
import { emBrasilia, paraInstante } from "@/lib/datas";
import { TegoApiError } from "@/lib/tego-api";
import type { Consulta } from "./AgendaCalendario";
import { PacienteBusca } from "@/components/pacientes/PacienteBusca";
import type { PacienteEscolhida } from "@/lib/pacientes";

const TIPOS = [
  { id: "primeira_vez",  label: "1ª Consulta",         duracao: 60 },
  { id: "ginecologica",  label: "Consulta Ginecológica", duracao: 30 },
  { id: "pre_natal",     label: "Pré-natal",             duracao: 20 },
  { id: "pos_parto",     label: "Pós-parto",             duracao: 30 },
  { id: "urgencia",      label: "Urgência GO",           duracao: 45 },
  { id: "retorno",       label: "Retorno",               duracao: 20 },
  { id: "oncologia",     label: "GO Oncológica",         duracao: 40 },
  { id: "reproducao",    label: "Reprodução Humana",     duracao: 50 },
];

const STATUS_OPCOES = [
  "agendada", "confirmada", "em_atendimento", "realizada",
  "cancelada_medico", "cancelada_paciente", "falta",
];

const STATUS_LABEL: Record<string, string> = {
  agendada:           "Agendada",
  confirmada:         "Confirmada",
  em_atendimento:     "Em atendimento",
  realizada:          "Realizada",
  cancelada_medico:   "Cancelada (médico)",
  cancelada_paciente: "Cancelada (paciente)",
  falta:              "Falta",
};

interface AgendaModalProps {
  consulta?: Consulta | null;
  inicial: { dia: string; hora: string };   // sugestão para consulta nova
  onFechar: () => void;
  onSalvar: (dados: Partial<Consulta> & { confirmar?: boolean }) => void | Promise<void>;
  onExcluir?: () => Promise<void>;
}

export function AgendaModal({ consulta, inicial, onFechar, onSalvar, onExcluir }: AgendaModalProps) {
  const isEdicao = !!consulta;

  const [paciente, setPaciente] = useState<PacienteEscolhida>({ id: consulta?.paciente_id ?? null, nome: consulta?.paciente ?? "" });
  const [tipo, setTipo] = useState(consulta?.tipo ?? "ginecologica");
  const [quando, setQuando] = useState(consulta ? emBrasilia(consulta.data_hora) : inicial);
  const [duracao, setDuracao] = useState(consulta?.duracao_min ?? 30);
  const [motivo, setMotivo] = useState(consulta?.motivo ?? "");
  const [igPrevista, setIgPrevista] = useState(consulta?.ig_prevista ?? "");
  const [status, setStatus] = useState(consulta?.status ?? "agendada");
  const [retornoInfo, setRetornoInfo] = useState<{ descricao: string; dias: number } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState("");
  const [aviso, setAviso] = useState("");   // horário no passado ou ocupado: a pessoa decide

  // Duração sugerida só quando a pessoa troca o tipo: abrir uma consulta não muda a duração gravada
  function mudarTipo(id: string) {
    setTipo(id); setAviso("");
    const t = TIPOS.find((t) => t.id === id);
    if (t) setDuracao(t.duracao);
  }

  // Consulta protocolo de retorno para pré-natal
  useEffect(() => {
    if (tipo === "pre_natal" && igPrevista) {
      const semanas = parseInt(igPrevista);
      if (!isNaN(semanas)) {
        fetch("/api/agenda/retorno-prenatal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ig_semanas: semanas }),
        })
          .then((r) => (r.ok ? r.json() : Promise.reject()))
          .then((d) => setRetornoInfo({ descricao: d.descricao, dias: d.dias_ate_proximo }))
          .catch(() => setRetornoInfo(null));
      }
    } else {
      setRetornoInfo(null);
    }
  }, [tipo, igPrevista]);

  async function excluir() {
    if (!onExcluir || !confirm("Excluir esta consulta da agenda?")) return;
    setSalvando(true); setErroSalvar("");
    try { await onExcluir(); }
    catch (e) { setErroSalvar(e instanceof Error ? e.message : "Não foi possível excluir."); }
    finally { setSalvando(false); }
  }

  async function salvar(confirmar = false) {
    if (!paciente.nome.trim()) { setErroSalvar("Informe o nome da paciente."); return; }
    if (!quando.dia || !quando.hora) { setErroSalvar("Confira a data (dd/mm/aaaa) e a hora (hh:mm, 24h)."); return; }
    setSalvando(true); setErroSalvar(""); setAviso("");
    try {
      await onSalvar({
        paciente: paciente.nome.trim(),
        paciente_id: paciente.id,
        tipo,
        data_hora: paraInstante(quando.dia, quando.hora),
        duracao_min: duracao,
        motivo,
        ig_prevista: igPrevista || undefined,
        status,
        confirmar,
      });
    } catch (e) {
      if (e instanceof TegoApiError && e.status === 409) { setAviso(e.message); return; }
      setErroSalvar(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onFechar}>
      <div
        className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-lg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
          <h2 className="text-white font-semibold">
            {isEdicao ? "Editar consulta" : "Nova consulta"}
          </h2>
          <button onClick={onFechar} className="text-slate-400 hover:text-white text-xl">×</button>
        </div>

        {/* Formulário */}
        <div className="p-6 space-y-4">
          {/* Paciente */}
          <div>
            <label className="block text-xs text-slate-400 mb-1">Paciente</label>
            <PacienteBusca value={paciente} onChange={setPaciente} escuro />
          </div>

          {/* Tipo */}
          <div>
            <label className="block text-xs text-slate-400 mb-1">Tipo de consulta</label>
            <select
              value={tipo}
              onChange={(e) => mudarTipo(e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
            >
              {TIPOS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>

          {/* Data/Hora + Duração */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ag-data" className="block text-xs text-slate-400 mb-1">Data</label>
              <CampoData id="ag-data" value={quando.dia} onChange={(dia) => { setQuando((q) => ({ ...q, dia })); setAviso(""); }}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500" />
            </div>
            <div>
              <label htmlFor="ag-hora" className="block text-xs text-slate-400 mb-1">Hora (24h)</label>
              <CampoHora id="ag-hora" value={quando.hora} onChange={(hora) => { setQuando((q) => ({ ...q, hora })); setAviso(""); }}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Duração (min)</label>
              <input
                type="number"
                value={duracao}
                onChange={(e) => { setDuracao(Number(e.target.value)); setAviso(""); }}
                min={5}
                step={5}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
              />
            </div>
          </div>

          {/* IG (pré-natal) */}
          {(tipo === "pre_natal" || tipo === "pos_parto") && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                IG prevista {tipo === "pre_natal" ? "(semanas)" : "(pós-parto)"}
              </label>
              <input
                value={igPrevista}
                onChange={(e) => setIgPrevista(e.target.value)}
                placeholder={tipo === "pre_natal" ? "ex: 28s3d" : "ex: 42 dias"}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-pink-500"
              />
              {retornoInfo && (
                <p className="text-xs text-pink-400 mt-1">
                  🔄 Próxima consulta protocolo: {retornoInfo.descricao} (em {retornoInfo.dias} dias)
                </p>
              )}
            </div>
          )}

          {/* Motivo */}
          <div>
            <label className="block text-xs text-slate-400 mb-1">Motivo / observações</label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={2}
              placeholder="Queixa principal, exames solicitados..."
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-pink-500"
            />
          </div>

          {/* Status (só na edição) */}
          {isEdicao && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
              >
                {STATUS_OPCOES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {erroSalvar && (
          <div className="mx-6 mb-2 bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-lg px-3 py-2">{erroSalvar}</div>
        )}

        {aviso && (
          <div role="alert" className="mx-6 mb-2 bg-amber-900/40 border border-amber-600 text-amber-100 text-sm rounded-lg px-3 py-2 space-y-2">
            <p>⚠️ {aviso}</p>
            <button onClick={() => salvar(true)} disabled={salvando}
              className="bg-amber-700 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium">
              {isEdicao ? "Salvar mesmo assim" : "Agendar mesmo assim"}
            </button>
          </div>
        )}

        {/* Rodapé */}
        <div className="flex gap-3 px-6 py-4 border-t border-slate-700">
          {isEdicao && onExcluir && (
            <button onClick={excluir} disabled={salvando}
              className="bg-red-900/50 hover:bg-red-800 text-red-200 px-3 py-2 rounded-lg text-sm transition-colors">
              Excluir
            </button>
          )}
          <button onClick={onFechar}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-300 py-2 rounded-lg text-sm transition-colors">
            Cancelar
          </button>
          <button
            onClick={() => salvar()}
            disabled={salvando || !paciente.nome.trim()}
            className="flex-1 bg-pink-600 hover:bg-pink-500 disabled:bg-slate-700 text-white py-2 rounded-lg text-sm font-medium transition-colors"
          >
            {salvando ? "Salvando..." : isEdicao ? "Salvar alterações" : "Agendar"}
          </button>
        </div>
      </div>
    </div>
  );
}
