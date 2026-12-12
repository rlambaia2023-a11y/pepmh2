"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPatch, apiPost } from "@/lib/tego-api";

type Tarefa = {
  id: string; dia: string; data: string; tipo: string; titulo: string; descricao: string;
  minutos: number; acao: string; area_id: number | null; concluida: boolean;
};
type Cronograma = {
  semana_inicio: string; semana_fim: string; config: { horas?: Record<string, number> };
  resumo: { horas_semana?: number; questoes_previstas?: number; areas_foco?: string[]; reta_final?: boolean; aviso?: string };
  tarefas: Tarefa[]; progresso: { tarefas: number; concluidas: number; percentual: number };
  dias: { id: string; nome: string; data: string }[];
};

const DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const CURTO: Record<string, string> = { seg: "Seg", ter: "Ter", qua: "Qua", qui: "Qui", sex: "Sex", sab: "Sáb", dom: "Dom" };
const ICONE: Record<string, string> = { simulado: "🏁", flashcards: "🃏", estudo: "📖", questoes: "📝", revisao: "🔁" };

export type DestinoCronograma = "simulado" | "flashcards" | "estudo" | "questoes" | "historico";

function hojeISO() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
function somaDias(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function fmtCurta(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}
function fmtMin(m: number) {
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}min` : ""}` : `${m} min`;
}

export function TegoCronograma({ onIr }: { onIr: (destino: DestinoCronograma) => void }) {
  const [cr, setCr] = useState<Cronograma | null>(null);
  const [semana, setSemana] = useState<string | null>(null);
  const [horas, setHoras] = useState<Record<string, number>>({});
  const [editando, setEditando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async (sem?: string | null) => {
    setCarregando(true); setErro("");
    try {
      const c = await apiGet<Cronograma>(`/api/cronograma/atual${sem ? `?semana=${sem}` : ""}`);
      setCr(c);
      setHoras(c.config.horas ?? {});
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar o cronograma.");
    } finally { setCarregando(false); }
  }, []);

  useEffect(() => { carregar(semana); }, [semana, carregar]);

  async function gerar() {
    setSalvando(true); setErro("");
    try {
      const c = await apiPost<Cronograma>("/api/cronograma/gerar", { horas, semana: cr?.semana_inicio });
      setCr(c); setEditando(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao gerar o cronograma.");
    } finally { setSalvando(false); }
  }

  async function alternar(t: Tarefa) {
    if (!cr) return;
    setCr({ ...cr, tarefas: cr.tarefas.map((x) => (x.id === t.id ? { ...x, concluida: !x.concluida } : x)) });
    try {
      setCr(await apiPatch<Cronograma>("/api/cronograma/tarefa", { tarefa_id: t.id, concluida: !t.concluida, semana: cr.semana_inicio }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
      carregar(cr.semana_inicio);
    }
  }

  const caixa = "bg-slate-800 rounded-xl border border-slate-700 p-5";
  if (carregando && !cr) return <div className="text-slate-400 text-sm">Montando seu cronograma…</div>;

  const hoje = hojeISO();
  const totalHoras = DIAS.reduce((s, d) => s + (Number(horas[d]) || 0), 0);

  return (
    <div className="space-y-4">
      {erro && <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-lg px-3 py-2">{erro}</div>}

      {cr && (
        <div className={`${caixa} space-y-3`}>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <button onClick={() => setSemana(somaDias(cr.semana_inicio, -7))} aria-label="Semana anterior"
                className="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200">‹</button>
              <h2 className="font-semibold text-white">
                Semana {fmtCurta(cr.semana_inicio)} a {fmtCurta(cr.semana_fim)}
              </h2>
              <button onClick={() => setSemana(somaDias(cr.semana_inicio, 7))} aria-label="Próxima semana"
                className="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200">›</button>
            </div>
            <button onClick={() => setEditando((v) => !v)}
              className="text-sm px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200">
              ⚙️ Minhas horas
            </button>
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-400 mb-1">
              <span>{cr.progresso.concluidas} de {cr.progresso.tarefas} tarefas</span>
              <span>{cr.progresso.percentual}% do tempo planejado</span>
            </div>
            <div className="w-full bg-slate-700 rounded-full h-2.5">
              <div className="bg-green-500 h-2.5 rounded-full transition-all" style={{ width: `${cr.progresso.percentual}%` }} />
            </div>
          </div>

          <div className="text-sm text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
            <span>⏱ {cr.resumo.horas_semana ?? 0} h na semana</span>
            {cr.resumo.questoes_previstas ? <span>📝 ~{cr.resumo.questoes_previstas} questões</span> : null}
            {cr.resumo.reta_final && <span className="text-orange-300">🔥 Reta final: simulado toda semana</span>}
          </div>
          {cr.resumo.areas_foco?.length ? (
            <p className="text-xs text-slate-400">
              Foco desta semana (pelo seu desempenho e peso na prova): <span className="text-slate-200">{cr.resumo.areas_foco.join(" · ")}</span>
            </p>
          ) : null}
          {cr.resumo.aviso && <p className="text-amber-300 text-sm">{cr.resumo.aviso}</p>}

          {editando && (
            <div className="border-t border-slate-700 pt-3 space-y-3">
              <p className="text-slate-400 text-xs">Quantas horas você consegue estudar em cada dia?</p>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {DIAS.map((d) => (
                  <label key={d} className="text-center text-xs text-slate-400">
                    {CURTO[d]}
                    <input type="number" min={0} max={14} step={0.5} value={horas[d] ?? 0}
                      onChange={(e) => setHoras({ ...horas, [d]: Number(e.target.value) })}
                      className="mt-1 w-full bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-sm text-white text-center" />
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <button onClick={gerar} disabled={salvando}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50">
                  {salvando ? "Gerando…" : "Refazer o plano da semana"}
                </button>
                <span className="text-xs text-slate-500">Total: {totalHoras} h · tarefas já concluídas são mantidas.</span>
              </div>
            </div>
          )}
        </div>
      )}

      {cr && cr.dias.map((dia) => {
        const tarefas = cr.tarefas.filter((t) => t.data === dia.data);
        const eHoje = dia.data === hoje;
        return (
          <div key={dia.id} className={`${caixa} ${eHoje ? "border-indigo-500" : ""}`}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-white font-semibold text-sm">
                {dia.nome} <span className="text-slate-400 font-normal">{fmtCurta(dia.data)}</span>
                {eHoje && <span className="ml-2 text-xs bg-indigo-600 text-white px-2 py-0.5 rounded-full">hoje</span>}
              </h3>
              <span className="text-xs text-slate-500">{fmtMin(tarefas.reduce((s, t) => s + t.minutos, 0))}</span>
            </div>
            {tarefas.length === 0 ? (
              <p className="text-slate-500 text-sm">Descanso.</p>
            ) : (
              <ul className="space-y-2">
                {tarefas.map((t) => (
                  <li key={t.id} className="flex items-start gap-3">
                    <input type="checkbox" checked={t.concluida} onChange={() => alternar(t)}
                      aria-label={`Concluir: ${t.titulo}`} className="mt-1 h-4 w-4 accent-green-500 cursor-pointer" />
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm ${t.concluida ? "line-through text-slate-500" : "text-slate-100"}`}>
                        {ICONE[t.tipo] ?? "•"} {t.titulo} <span className="text-xs text-slate-500">· {fmtMin(t.minutos)}</span>
                      </div>
                      <div className="text-xs text-slate-400">{t.descricao}</div>
                    </div>
                    {!t.concluida && (
                      <button onClick={() => onIr(t.acao as DestinoCronograma)}
                        className="text-xs px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-indigo-200 shrink-0">
                        Abrir
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
