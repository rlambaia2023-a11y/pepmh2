"use client";

import { useState } from "react";
import { dataBR, diaSemana, emBrasilia, hojeISO, horaBR, proximaHoraCheia, segundaDaSemana, somaDias } from "@/lib/datas";
import { AgendaModal } from "./AgendaModal";

const TIPOS_COR: Record<string, string> = {
  ginecologica:  "bg-indigo-600",
  pre_natal:     "bg-pink-600",
  pos_parto:     "bg-orange-500",
  urgencia:      "bg-red-600",
  retorno:       "bg-purple-600",
  oncologia:     "bg-sky-600",
  reproducao:    "bg-emerald-600",
  primeira_vez:  "bg-amber-500",
};

const TIPOS_LABEL: Record<string, string> = {
  ginecologica:  "Ginecológica",
  pre_natal:     "Pré-natal",
  pos_parto:     "Pós-parto",
  urgencia:      "Urgência",
  retorno:       "Retorno",
  oncologia:     "Oncologia GO",
  reproducao:    "Reprodução",
  primeira_vez:  "1ª Consulta",
};

const STATUS_COR: Record<string, string> = {
  agendada:       "border-l-slate-400",
  confirmada:     "border-l-green-500",
  em_atendimento: "border-l-yellow-400",
  realizada:      "border-l-slate-500 opacity-60",
  cancelada_medico: "border-l-red-500 opacity-50",
  cancelada_paciente: "border-l-orange-500 opacity-50",
  falta:          "border-l-red-700 opacity-50",
};

export type Consulta = {
  id: string;
  paciente: string;
  paciente_id?: string | null;
  tipo: string;
  data_hora: string;
  duracao_min: number;
  status: string;
  ig_prevista?: string;
  motivo?: string;
};

interface AgendaCalendarioProps {
  consultas?: Consulta[];
  onConsultaClick?: (c: Consulta) => void;
  onSalvar?: (dados: Partial<Consulta> & { confirmar?: boolean }, existente: Consulta | null) => Promise<void>;
  onExcluir?: (c: Consulta) => Promise<void>;
}

export function AgendaCalendario({
  consultas = [],
  onConsultaClick,
  onSalvar,
  onExcluir,
}: AgendaCalendarioProps) {
  const [refDate, setRefDate] = useState(hojeISO);          // dias em AAAA-MM-DD, no fuso de Brasília
  const [modalAberto, setModalAberto] = useState(false);
  const [dataSelecionada, setDataSelecionada] = useState(proximaHoraCheia);
  const [consultaSelecionada, setConsultaSelecionada] = useState<Consulta | null>(null);

  const inicio = segundaDaSemana(refDate);
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(inicio, i));
  const hoje = hojeISO();

  function irSemana(delta: number) {
    setRefDate(somaDias(refDate, delta * 7));
  }

  // Sem dia, ou no dia da próxima hora cheia: essa hora. Em outro dia do calendário: 08:00, início do expediente.
  function abrirNovaConsulta(dia?: string) {
    const proxima = proximaHoraCheia();
    setDataSelecionada(!dia || dia === hoje || dia === proxima.dia ? proxima : { dia, hora: "08:00" });
    setConsultaSelecionada(null);
    setModalAberto(true);
  }

  function abrirConsulta(c: Consulta) {
    setConsultaSelecionada(c);
    setModalAberto(true);
    onConsultaClick?.(c);
  }

  const totalSemana = consultas.filter((c) =>
    dias.includes(emBrasilia(c.data_hora).dia)
  ).length;

  return (
    <div className="bg-slate-900 rounded-xl border border-slate-700 overflow-hidden">
      {/* Header da semana */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 sm:px-5 py-3 bg-slate-800 border-b border-slate-700">
        <div className="flex items-center gap-1 sm:gap-3">
          <button onClick={() => irSemana(-1)}
            className="text-slate-400 hover:text-white px-2 py-1 rounded hover:bg-slate-700 transition-colors text-lg">
            ‹
          </button>
          <span className="text-white font-medium text-sm whitespace-nowrap" suppressHydrationWarning>
            {dataBR(inicio)} – {dataBR(dias[6])}
          </span>
          <button onClick={() => irSemana(1)}
            className="text-slate-400 hover:text-white px-2 py-1 rounded hover:bg-slate-700 transition-colors text-lg">
            ›
          </button>
          <button onClick={() => setRefDate(hojeISO())}
            className="text-xs text-slate-400 hover:text-white border border-slate-600 px-2 py-1 rounded hover:bg-slate-700 transition-colors">
            Hoje
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 grow sm:grow-0">
          <span className="text-slate-400 text-xs">{totalSemana} consultas esta semana</span>
          <button onClick={() => abrirNovaConsulta()}
            className="bg-pink-600 hover:bg-pink-500 text-white px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors">
            + Agendar
          </button>
        </div>
      </div>

      {/* Semana: 7 colunas; no celular, um dia por linha */}
      <div className="grid grid-cols-1 sm:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-slate-700">
        {dias.map((dia, i) => {
          const isHoje = dia === hoje;
          const consultasDia = consultas
            .filter((c) => emBrasilia(c.data_hora).dia === dia)
            .sort((a, b) => a.data_hora.localeCompare(b.data_hora));

          return (
            <div key={i} className={`sm:min-h-[320px] min-w-0 flex sm:flex-col ${isHoje ? "bg-slate-800/50" : ""}`}>
              {/* Cabeçalho do dia */}
              <div title={dataBR(dia)}
                className={`text-center w-14 shrink-0 sm:w-auto py-2 border-r sm:border-r-0 sm:border-b border-slate-700 cursor-pointer hover:bg-slate-700/40 transition-colors`}
                onClick={() => abrirNovaConsulta(dia)}
              >
                <div className="text-xs text-slate-500 uppercase" suppressHydrationWarning>
                  {diaSemana(dia).slice(0, 3)}
                </div>
                <div className={`text-sm font-semibold mt-0.5 ${
                  isHoje
                    ? "bg-pink-600 text-white w-7 h-7 flex items-center justify-center rounded-full mx-auto"
                    : "text-slate-300"
                }`}>
                  {Number(dia.slice(8))}
                </div>
              </div>

              {/* Consultas do dia */}
              <div className="flex-1 min-w-0 p-1 space-y-1 sm:overflow-y-auto sm:max-h-[280px]">
                {consultasDia.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => abrirConsulta(c)}
                    className={`w-full text-left rounded border-l-4 ${STATUS_COR[c.status] ?? "border-l-slate-400"} bg-slate-800 hover:bg-slate-700 px-2 py-1.5 transition-colors`}
                  >
                    <div className="flex items-center gap-1">
                      <span className={`inline-block w-1.5 h-1.5 rounded-full ${TIPOS_COR[c.tipo] ?? "bg-slate-500"}`} />
                      <span className="text-xs text-slate-400">{horaBR(c.data_hora)}</span>
                    </div>
                    <div className="text-xs text-white truncate font-medium leading-tight">
                      {c.paciente}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {TIPOS_LABEL[c.tipo] ?? c.tipo}
                      {c.ig_prevista ? ` · ${c.ig_prevista}` : ""}
                    </div>
                  </button>
                ))}

                {consultasDia.length === 0 && (
                  <button
                    onClick={() => abrirNovaConsulta(dia)}
                    className="w-full h-full min-h-[40px] flex items-center justify-center text-slate-700 hover:text-slate-500 text-xs hover:bg-slate-800/40 rounded transition-colors"
                  >
                    +
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legenda */}
      <div className="px-5 py-2 bg-slate-800/50 border-t border-slate-700 flex gap-4 flex-wrap">
        {Object.entries(TIPOS_LABEL).map(([k, v]) => (
          <div key={k} className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${TIPOS_COR[k]}`} />
            <span className="text-xs text-slate-500">{v}</span>
          </div>
        ))}
      </div>

      {/* Modal */}
      {modalAberto && (
        <AgendaModal
          consulta={consultaSelecionada}
          inicial={dataSelecionada}
          onFechar={() => setModalAberto(false)}
          onSalvar={async (dados) => {
            if (onSalvar) await onSalvar(dados, consultaSelecionada);
            setModalAberto(false);
          }}
          onExcluir={consultaSelecionada && onExcluir ? async () => {
            await onExcluir(consultaSelecionada);
            setModalAberto(false);
          } : undefined}
        />
      )}
    </div>
  );
}
