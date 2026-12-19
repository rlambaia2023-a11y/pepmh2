"use client";

import { Esqueleto } from "@/components/Esqueleto";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiDelete, tegoGet, tegoPost } from "@/lib/tego-api";

type Item = { ordem: number; enunciado: string; alternativas: Record<string, string>; resposta: string | null; marcada: boolean };
type Estado = {
  id: string; status: string; minutos_por_bloco: number; bloco_atual: number | null;
  total_questoes?: number; por_bloco?: number;
  agora: string; prazo: string | null;
  blocos: Record<string, { total: number; respondidas: number; marcadas: number }>;
  preparo: { etapa?: string; a_gerar?: number; geradas?: number; mensagem?: string };
  itens: Item[];
};
type PontoArea = { nome: string; taxa: number; acertos: number; total: number };
type Resultado = {
  nota: number; acertos: number; total: number; respondidas: number; ginecologia: number; obstetricia: number;
  erros?: number; em_branco?: number; pontos_fortes?: PontoArea[]; pontos_fracos?: PontoArea[];
  aprovado: boolean; minutos_usados: { ginecologia: number | null; obstetricia: number | null };
  por_area: { area_id: number; nome: string; total: number; acertos: number; taxa: number | null; grande_area: string }[];
  itens: { ordem: number; bloco: number; area: string; topico: string | null; enunciado: string; resposta: string | null;
           gabarito: string; correta: boolean; marcada: boolean; explicacao: string; referencia: string | null;
           alternativas: Record<string, string> }[];
};

const BASE = "simulado-completo";
const QUANTIDADES = [10, 20, 30, 40, 60, 90, 120] as const;
const DOCENTES = ["admin", "professor", "mentor"];
// ritmo da prova: 2 min por questão; as outras opções apertam ou afrouxam esse ritmo
const RITMOS = [
  { id: "prova", fator: 2, rotulo: "igual à prova" },
  { id: "rapido", fator: 1.5, rotulo: "treino de ritmo" },
  { id: "folga", fator: 2.5, rotulo: "mais folga" },
] as const;

function fmtMin(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? m.toString().padStart(2, "0") : ""}` : `${m} min`;
}
const NOME_BLOCO: Record<number, string> = { 1: "Ginecologia", 2: "Obstetrícia" };

function fmtRelogio(seg: number) {
  const s = Math.max(0, Math.floor(seg));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${h}:${m.toString().padStart(2, "0")}:${ss.toString().padStart(2, "0")}`;
}

export function TegoSimuladoCompleto({ quantidadeInicial }: { quantidadeInicial?: number } = {}) {
  const [est, setEst] = useState<Estado | null>(null);
  const [res, setRes] = useState<Resultado | null>(null);
  const [erroRes, setErroRes] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [quantidade, setQuantidade] = useState<number>(quantidadeInicial ?? 120);
  useEffect(() => { if (quantidadeInicial) setQuantidade(quantidadeInicial); }, [quantidadeInicial]);
  const [ritmo, setRitmo] = useState<(typeof RITMOS)[number]["id"]>("prova");
  const [docente, setDocente] = useState(false);
  const [atual, setAtual] = useState(0);
  const [restante, setRestante] = useState<number | null>(null);
  const [confirmarEntrega, setConfirmarEntrega] = useState(false);
  const [filtroRevisao, setFiltroRevisao] = useState<"erradas" | "todas" | "marcadas" | "branco">("erradas");
  const [abertas, setAbertas] = useState<Record<number, boolean>>({});
  const offset = useRef(0);            // diferença entre o relógio do servidor e o do aparelho
  const fechando = useRef(false);

  const aplicar = useCallback(async (e: Estado | null) => {
    setEst(e);
    if (e?.agora) offset.current = new Date(e.agora).getTime() - Date.now();
    if (e?.status === "concluido") {
      setErroRes("");
      // tenta até 3 vezes (a correção pode levar um instante); se não vier, avisa em vez de ficar parado
      for (let t = 0; t < 3; t++) {
        try { setRes(await tegoGet<Resultado>(`${BASE}/${e.id}/resultado`)); return; }
        catch (err) {
          if (t === 2) setErroRes(err instanceof Error ? err.message : "Não foi possível carregar o resultado.");
          else await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
  }, []);

  const recarregar = useCallback(async (id?: string) => {
    setErro("");
    try {
      if (id) await aplicar(await tegoGet<Estado>(`${BASE}/${id}`));
      else {
        const r = await tegoGet<{ simulado: Estado | null }>(`${BASE}/atual`);
        await aplicar(r.simulado);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar o simulado.");
    } finally { setCarregando(false); }
  }, [aplicar]);

  useEffect(() => { recarregar(); }, [recarregar]);
  useEffect(() => {
    try { setDocente(DOCENTES.includes(JSON.parse(localStorage.getItem("mt_user") || "null")?.role)); } catch { /* aluno */ }
  }, []);

  // Acompanha o preparo das questões
  useEffect(() => {
    if (est?.status !== "preparando") return;
    const t = setInterval(() => recarregar(est.id), 3000);
    return () => clearInterval(t);
  }, [est?.status, est?.id, recarregar]);

  // Cronômetro (o prazo é do servidor; aqui só exibimos)
  useEffect(() => {
    if (!est?.prazo) { setRestante(null); return; }
    const prazo = new Date(est.prazo).getTime();
    const tick = () => {
      const r = (prazo - (Date.now() + offset.current)) / 1000;
      setRestante(r);
      if (r <= 0 && !fechando.current) {
        fechando.current = true;
        setTimeout(() => { recarregar(est.id).finally(() => { fechando.current = false; }); }, 2500);
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [est?.prazo, est?.id, recarregar]);

  async function acao(fn: () => Promise<Estado>) {
    setErro("");
    try { await aplicar(await fn()); setAtual(0); setConfirmarEntrega(false); window.scrollTo({ top: 0 }); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível concluir a ação."); }
  }

  const porBloco = quantidade / 2;
  const minutosBloco = (fator: number) => Math.max(5, Math.round(porBloco * fator));
  const fatorAtual = RITMOS.find((x) => x.id === ritmo)!.fator;
  const iniciar = (qtd = quantidade, min = minutosBloco(fatorAtual)) =>
    acao(() => tegoPost<Estado>(`${BASE}/iniciar`, { quantidade: qtd, minutos_por_bloco: min }));
  const comecarBloco = () => acao(() => tegoPost<Estado>(`${BASE}/${est!.id}/comecar-bloco`, {}));
  const entregar = () => acao(() => tegoPost<Estado>(`${BASE}/${est!.id}/encerrar-bloco`, {}));
  // depois do erro: tenta de novo com o mesmo tamanho e tempo
  async function recomecar() {
    const qtd = est?.total_questoes ?? quantidade, min = est?.minutos_por_bloco;
    if (est) { try { await tegoPost(`${BASE}/${est.id}/abandonar`, {}); } catch { /* segue */ } }
    setRes(null); setEst(null);
    await iniciar(qtd, min ?? minutosBloco(fatorAtual));
  }
  // depois do resultado: volta para a tela de escolha
  function novoSimulado() { setRes(null); setEst(null); setAtual(0); window.scrollTo({ top: 0 }); }
  async function apagarSimulado() {
    if (!est || !confirm("Apagar este simulado de vez? Ele sai do histórico e as notas dele deixam de contar.")) return;
    try { await apiDelete(`/api/historico/simulados/${est.id}`); novoSimulado(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível apagar."); }
  }
  async function abandonar() {
    if (!est || !confirm("Cancelar este simulado? As respostas dele não contam no histórico.")) return;
    try { await tegoPost(`${BASE}/${est.id}/abandonar`, {}); } catch { /* segue */ }
    setEst(null); setRes(null);
  }

  // Salva a resposta na hora (otimista) — se a rede falhar, avisa
  async function marcar(ordem: number, mudanca: { resposta?: string | null; marcada?: boolean }) {
    if (!est) return;
    const antes = est;
    setEst({ ...est, itens: est.itens.map((i) => (i.ordem === ordem ? { ...i, ...mudanca } : i)) });
    try {
      await tegoPost(`${BASE}/${est.id}/responder`, { ordem, ...mudanca });
    } catch (e) {
      setEst(antes);
      setErro(e instanceof Error ? e.message : "A resposta não foi salva. Verifique a internet.");
      if (e instanceof Error && e.message.includes("tempo")) recarregar(est.id);
    }
  }

  const caixa = "bg-slate-800 rounded-xl border border-slate-700 p-6";
  const btn = "px-5 py-2.5 rounded-lg text-sm font-medium transition-colors";

  if (carregando) return <Esqueleto escuro linhas={4} />;

  const erroBox = erro && (
    <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-lg px-3 py-2 mb-4">{erro}</div>
  );

  // ── Sem simulado: tela de início ────────────────────────────────────────
  if (!est || est.status === "cancelado") {
    return (
      <div className={`${caixa} max-w-2xl space-y-4`}>
        {erroBox}
        <h2 className="font-semibold text-white text-lg">🏁 Simulado completo TEGO</h2>
        {/* quando a tela do Simulado já tem a escolha no topo, não repete aqui */}
        {!quantidadeInicial && <div className="space-y-2">
          <p className="text-slate-300 text-sm font-medium">Quantas questões?</p>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2" role="radiogroup" aria-label="Quantidade de questões">
            {QUANTIDADES.map((q) => (
              <button key={q} type="button" role="radio" aria-checked={quantidade === q} onClick={() => setQuantidade(q)}
                className={`py-2.5 rounded-lg text-sm font-semibold border transition-colors ${quantidade === q
                  ? "bg-indigo-600 border-indigo-400 text-white" : "bg-slate-900/40 border-slate-600 text-slate-300 hover:border-indigo-400"}`}>
                {q}
              </button>
            ))}
          </div>
          <p className="text-slate-500 text-xs">{quantidade === 120 ? "120 é o tamanho real da 1ª fase." : "Simulado menor, com a mesma divisão da prova."}</p>
        </div>}
        <ul className="text-slate-300 text-sm space-y-1.5 list-disc pl-5">
          <li>{quantidade} questões de 4 alternativas, no padrão da 1ª fase da prova.</li>
          <li>Bloco 1: {porBloco} de Ginecologia. Bloco 2: {porBloco} de Obstetrícia. Intervalo entre eles.</li>
          <li>Cronômetro por bloco. Quando o tempo acaba, o bloco é entregue sozinho.</li>
          <li>Suas respostas ficam salvas no servidor: se a internet cair ou você fechar a página, continua de onde parou.</li>
          <li>Para passar: pelo menos 60% em Ginecologia <strong>e</strong> 60% em Obstetrícia.</li>
        </ul>
        <div className="flex items-center gap-3 flex-wrap">
          <label className="text-slate-400 text-sm" htmlFor="min-bloco">Tempo por bloco:</label>
          <select id="min-bloco" value={ritmo} onChange={(e) => setRitmo(e.target.value as typeof ritmo)}
            className="bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white">
            {RITMOS.map((x) => (
              <option key={x.id} value={x.id}>{fmtMin(minutosBloco(x.fator))} ({x.rotulo})</option>
            ))}
          </select>
        </div>
        <button onClick={() => iniciar()} className={`${btn} bg-indigo-600 hover:bg-indigo-500 text-white w-full`}>
          Preparar simulado de {quantidade} questões
        </button>
        <p className="text-slate-500 text-xs">
          As questões vêm do banco da plataforma; o que faltar é gerado pela IA na hora. Da primeira vez pode levar alguns minutos.
        </p>
      </div>
    );
  }

  // ── Preparando ───────────────────────────────────────────────────────────
  if (est.status === "preparando") {
    const total = est.preparo.a_gerar ?? 0, feitas = est.preparo.geradas ?? 0;
    const pct = total ? Math.min(100, Math.round((feitas / total) * 100)) : 15;
    return (
      <div className={`${caixa} max-w-2xl space-y-4`}>
        {erroBox}
        <h2 className="font-semibold text-white text-lg">⏳ Preparando seu simulado</h2>
        <p className="text-slate-300 text-sm">
          {est.preparo.etapa === "montando" ? "Montando os dois blocos…"
            : total ? `Gerando questões novas: ${feitas} de ${total}.` : "Separando questões que você ainda não viu…"}
        </p>
        <div className="w-full bg-slate-700 rounded-full h-2.5">
          <div className="bg-indigo-500 h-2.5 rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-slate-500 text-xs">Pode sair desta tela; o preparo continua e você volta depois.</p>
        <button onClick={abandonar} className={`${btn} bg-slate-700 hover:bg-slate-600 text-slate-300`}>Cancelar</button>
      </div>
    );
  }

  if (est.status === "erro") {
    return (
      <div className={`${caixa} max-w-2xl space-y-4`}>
        <h2 className="font-semibold text-white text-lg">Não deu para montar o simulado</h2>
        <p className="text-red-300 text-sm">{est.preparo.mensagem ?? "Erro desconhecido."}</p>
        <div className="flex gap-3">
          <button onClick={recomecar} className={`${btn} bg-indigo-600 hover:bg-indigo-500 text-white`}>Tentar de novo</button>
          <button onClick={abandonar} className={`${btn} bg-slate-700 hover:bg-slate-600 text-slate-300`}>Cancelar</button>
        </div>
      </div>
    );
  }

  // ── Pronto ou intervalo ──────────────────────────────────────────────────
  if (est.status === "pronto" || est.status === "intervalo") {
    const proximo = est.status === "pronto" ? 1 : 2;
    const b1 = est.blocos["1"];
    return (
      <div className={`${caixa} max-w-2xl space-y-4`}>
        {erroBox}
        {est.status === "intervalo" && (
          <p className="text-green-300 text-sm">
            ✅ Bloco de Ginecologia entregue ({b1?.respondidas ?? 0} de {b1?.total ?? est.por_bloco ?? 60} respondidas). Respire, beba água.
            <br /><span className="text-slate-300">Ainda falta o bloco de Obstetrícia: o resultado, com acertos, erros e pontos fortes, aparece quando ele for entregue.</span>
          </p>
        )}
        <h2 className="font-semibold text-white text-lg">
          Bloco {proximo}: {NOME_BLOCO[proximo]} — {est.blocos[String(proximo)]?.total ?? est.por_bloco ?? 60} questões
        </h2>
        <p className="text-slate-300 text-sm">
          Você terá {est.minutos_por_bloco} minutos. O cronômetro começa ao clicar e não pausa.
        </p>
        <div className="flex gap-3 flex-wrap">
          <button onClick={comecarBloco} className={`${btn} bg-green-600 hover:bg-green-500 text-white`}>
            Começar {NOME_BLOCO[proximo]}
          </button>
          <button onClick={abandonar} className={`${btn} bg-slate-700 hover:bg-slate-600 text-slate-300`}>Cancelar simulado</button>
        </div>
      </div>
    );
  }

  // ── Prova em andamento ───────────────────────────────────────────────────
  if (est.status === "bloco1" || est.status === "bloco2") {
    const itens = est.itens;
    const q = itens[Math.min(atual, itens.length - 1)];
    const respondidas = itens.filter((i) => i.resposta).length;
    const marcadas = itens.filter((i) => i.marcada).length;
    const pouco = restante !== null && restante < 600;
    return (
      <div className="space-y-4">
        {erroBox}
        {/* Barra superior fixa: bloco, relógio, progresso */}
        <div className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border border-slate-700 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-sm text-slate-300">
            <strong className="text-white">{NOME_BLOCO[est.bloco_atual ?? 1]}</strong> · {respondidas}/{itens.length} respondidas
            {marcadas > 0 && <span className="text-amber-300"> · {marcadas} para revisar</span>}
          </div>
          <div className={`font-mono text-xl font-bold ${pouco ? "text-red-400 animate-pulse" : "text-green-400"}`}
               aria-live="polite" title="Tempo restante do bloco">
            ⏱ {restante !== null ? fmtRelogio(restante) : "--:--"}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
          {/* Questão */}
          {q && (
            <div className="bg-slate-800 rounded-xl border border-slate-700 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Questão {atual + 1} de {itens.length}</span>
                <button onClick={() => marcar(q.ordem, { marcada: !q.marcada })}
                  className={`text-xs px-3 py-1 rounded-full border ${q.marcada ? "bg-amber-600/30 border-amber-500 text-amber-200" : "border-slate-600 text-slate-400 hover:text-slate-200"}`}>
                  {q.marcada ? "★ Marcada para revisar" : "☆ Marcar para revisar"}
                </button>
              </div>
              <p className="text-slate-100 text-sm leading-relaxed whitespace-pre-line">{q.enunciado}</p>
              <div className="space-y-2">
                {(["A", "B", "C", "D"] as const).map((l) => (
                  <button key={l} onClick={() => marcar(q.ordem, { resposta: q.resposta === l ? null : l })}
                    className={`w-full text-left border rounded-lg px-4 py-3 text-sm transition-all ${
                      q.resposta === l ? "bg-indigo-600 border-indigo-400 text-white"
                        : "bg-slate-900/40 border-slate-600 text-slate-300 hover:border-indigo-400"}`}>
                    <strong>{l})</strong> {q.alternativas[l]}
                  </button>
                ))}
              </div>
              <div className="flex justify-between gap-2">
                <button disabled={atual === 0} onClick={() => setAtual((a) => a - 1)}
                  className={`${btn} bg-slate-700 hover:bg-slate-600 text-slate-200 disabled:opacity-40`}>← Anterior</button>
                {atual < itens.length - 1 ? (
                  <button onClick={() => setAtual((a) => a + 1)} className={`${btn} bg-slate-700 hover:bg-slate-600 text-slate-200`}>Próxima →</button>
                ) : (
                  <button onClick={() => setConfirmarEntrega(true)} className={`${btn} bg-green-600 hover:bg-green-500 text-white`}>Entregar bloco</button>
                )}
              </div>
            </div>
          )}

          {/* Mapa de questões */}
          <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 space-y-3 h-fit">
            <div className="text-xs text-slate-400">Mapa do bloco</div>
            <div className="grid grid-cols-8 lg:grid-cols-6 gap-1.5">
              {itens.map((it, i) => (
                <button key={it.ordem} onClick={() => setAtual(i)} aria-label={`Questão ${i + 1}`}
                  className={`h-8 rounded text-xs font-semibold border ${
                    i === atual ? "ring-2 ring-white" : ""} ${
                    it.marcada ? "bg-amber-600/40 border-amber-500 text-amber-100"
                      : it.resposta ? "bg-indigo-600/60 border-indigo-400 text-white"
                      : "bg-slate-900/50 border-slate-600 text-slate-400"}`}>
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-slate-500 space-y-0.5">
              <div><span className="inline-block w-3 h-3 bg-indigo-600/60 rounded mr-1 align-middle" />respondida</div>
              <div><span className="inline-block w-3 h-3 bg-amber-600/40 rounded mr-1 align-middle" />marcada para revisar</div>
            </div>
            <button onClick={() => setConfirmarEntrega(true)} className={`${btn} w-full bg-green-700 hover:bg-green-600 text-white`}>
              Entregar bloco
            </button>
          </div>
        </div>

        {confirmarEntrega && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="bg-slate-800 border border-slate-600 rounded-xl p-6 max-w-sm w-full space-y-4 relative">
              <button onClick={() => setConfirmarEntrega(false)} aria-label="Fechar"
                className="absolute top-2 right-3 text-slate-400 hover:text-white text-xl">×</button>
              <h3 className="text-white font-semibold">Entregar {NOME_BLOCO[est.bloco_atual ?? 1]}?</h3>
              <p className="text-slate-300 text-sm">
                {itens.length - respondidas > 0
                  ? `${itens.length - respondidas} questões estão em branco e contam como erro.`
                  : "Todas as questões estão respondidas."}
                {marcadas > 0 && ` ${marcadas} estão marcadas para revisar.`} Depois de entregar, não dá para voltar.
              </p>
              <div className="flex gap-3">
                <button onClick={entregar} className={`${btn} bg-green-600 hover:bg-green-500 text-white flex-1`}>Entregar</button>
                <button onClick={() => setConfirmarEntrega(false)} className={`${btn} bg-slate-700 hover:bg-slate-600 text-slate-200 flex-1`}>Voltar</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Resultado ────────────────────────────────────────────────────────────
  if (est.status === "concluido") {
    if (!res) {
      if (!erroRes) return <div className="text-slate-400 text-sm">Corrigindo…</div>;
      return (
        <div className={`${caixa} max-w-xl space-y-3`}>
          <p className="text-red-200 text-sm">O simulado foi entregue, mas o resultado não carregou: {erroRes}</p>
          <button onClick={() => recarregar(est.id)} className={`${btn} bg-indigo-600 hover:bg-indigo-500 text-white`}>
            Carregar resultado de novo
          </button>
        </div>
      );
    }
    const cor = (t: number | null) => t === null ? "text-slate-400" : t >= 60 ? "text-green-400" : "text-red-400";
    // se o servidor ainda for o antigo, calcula aqui mesmo
    const emBranco = res.em_branco ?? res.itens.filter((i) => !i.resposta).length;
    const erros = res.erros ?? res.itens.filter((i) => i.resposta && !i.correta).length;
    const comTaxa = res.por_area.filter((a) => a.taxa !== null) as (Resultado["por_area"][number] & { taxa: number })[];
    const fortes = res.pontos_fortes ?? comTaxa.filter((a) => a.taxa >= 70).sort((a, b) => b.taxa - a.taxa);
    const fracos = res.pontos_fracos ?? comTaxa.filter((a) => a.taxa < 60).sort((a, b) => a.taxa - b.taxa);
    const lista = res.itens.filter((i) =>
      filtroRevisao === "todas" ? true : filtroRevisao === "marcadas" ? i.marcada
        : filtroRevisao === "branco" ? !i.resposta : !i.correta);
    return (
      <div className="space-y-5">
        <div className={`${caixa} space-y-4`}>
          {erroBox}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-semibold text-white text-lg">Resultado do simulado</h2>
            <span className={`px-3 py-1 rounded-full text-sm font-bold ${res.aprovado ? "bg-green-700 text-white" : "bg-red-800 text-red-100"}`}>
              {res.aprovado ? "Aprovado nos critérios da prova" : "Abaixo do mínimo da prova"}
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { l: "Nota geral", v: `${res.nota}%`, c: cor(res.nota) },
              { l: "Ginecologia", v: `${res.ginecologia}%`, c: cor(res.ginecologia) },
              { l: "Obstetrícia", v: `${res.obstetricia}%`, c: cor(res.obstetricia) },
              { l: "Acertos", v: `${res.acertos}/${res.total}`, c: "text-green-400" },
              { l: "Erros", v: `${erros}`, c: erros ? "text-red-400" : "text-slate-300" },
              { l: "Em branco", v: `${emBranco}`, c: emBranco ? "text-amber-300" : "text-slate-300" },
            ].map((k) => (
              <div key={k.l} className="bg-slate-900/50 rounded-lg p-3 text-center">
                <div className={`text-2xl font-bold ${k.c}`}>{k.v}</div>
                <div className="text-xs text-slate-400">{k.l}</div>
              </div>
            ))}
          </div>
          <p className="text-slate-400 text-xs">
            Respondidas: {res.respondidas} de {res.total}. Tempo usado: Ginecologia {res.minutos_usados.ginecologia ?? "—"} min ·
            Obstetrícia {res.minutos_usados.obstetricia ?? "—"} min. Critério: mínimo de 60% em cada área. Questão em branco conta como erro na prova.
          </p>
          <div className="grid md:grid-cols-2 gap-3">
            <div className="bg-green-900/20 border border-green-800 rounded-lg p-3">
              <h4 className="text-green-400 font-semibold text-sm mb-2">✅ Pontos fortes (70% ou mais)</h4>
              {fortes.length === 0
                ? <p className="text-slate-400 text-xs">Nenhuma área chegou a 70% desta vez.</p>
                : <ul className="space-y-1">{fortes.map((a) => (
                    <li key={a.nome} className="text-sm text-slate-200 flex justify-between gap-2">
                      <span>{a.nome}</span><span className="text-green-400 font-semibold">{a.taxa}% <span className="text-slate-500 font-normal">({a.acertos}/{a.total})</span></span>
                    </li>))}</ul>}
            </div>
            <div className="bg-red-900/20 border border-red-800 rounded-lg p-3">
              <h4 className="text-red-400 font-semibold text-sm mb-2">📌 Precisa reforçar (abaixo de 60%)</h4>
              {fracos.length === 0
                ? <p className="text-slate-400 text-xs">Todas as áreas ficaram em 60% ou mais.</p>
                : <ul className="space-y-1">{fracos.map((a) => (
                    <li key={a.nome} className="text-sm text-slate-200 flex justify-between gap-2">
                      <span>{a.nome}</span><span className="text-red-400 font-semibold">{a.taxa}% <span className="text-slate-500 font-normal">({a.acertos}/{a.total})</span></span>
                    </li>))}</ul>}
            </div>
          </div>
          <div className="space-y-2">
            {res.por_area.map((a) => (
              <div key={a.area_id} className="flex items-center gap-3 text-sm">
                <span className="w-56 truncate text-slate-300">{a.nome}</span>
                <div className="flex-1 bg-slate-700 rounded-full h-2">
                  <div className={`h-2 rounded-full ${a.taxa !== null && a.taxa >= 60 ? "bg-green-500" : "bg-red-500"}`} style={{ width: `${a.taxa ?? 0}%` }} />
                </div>
                <span className={`w-20 text-right font-semibold ${cor(a.taxa)}`}>{a.taxa}% <span className="text-slate-500 font-normal">({a.acertos}/{a.total})</span></span>
              </div>
            ))}
          </div>
          <div className="flex gap-3 flex-wrap">
            <button onClick={novoSimulado} className={`${btn} bg-indigo-600 hover:bg-indigo-500 text-white`}>Fazer outro simulado</button>
            {docente && (
              <button onClick={apagarSimulado} className={`${btn} bg-red-900/60 hover:bg-red-800 text-red-100 border border-red-700`}>
                🗑️ Apagar este simulado
              </button>
            )}
          </div>
        </div>

        <div className={`${caixa} space-y-3`}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-white font-semibold">Revisão comentada</h3>
            <div className="flex gap-1 flex-wrap">
              {([["erradas", "Erradas"], ["branco", "Em branco"], ["marcadas", "Marcadas"], ["todas", "Todas"]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setFiltroRevisao(k)}
                  className={`text-xs px-3 py-1.5 rounded-lg ${filtroRevisao === k ? "bg-indigo-600 text-white" : "bg-slate-700 text-slate-300"}`}>{l}</button>
              ))}
            </div>
          </div>
          {lista.length === 0 && <p className="text-slate-400 text-sm">Nada nesta lista.</p>}
          {lista.map((i) => (
            <div key={i.ordem} className="border border-slate-700 rounded-lg">
              <button onClick={() => setAbertas((a) => ({ ...a, [i.ordem]: !a[i.ordem] }))}
                className="w-full text-left px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-sm text-slate-200">
                  <strong className={i.correta ? "text-green-400" : "text-red-400"}>{i.correta ? "✓" : "✗"} Q{i.ordem}</strong>
                  {" "}<span className="text-slate-400">{i.area}{i.topico ? ` · ${i.topico}` : ""}</span>
                </span>
                <span className="text-xs text-slate-400 shrink-0">
                  {i.resposta ? `marcou ${i.resposta}` : "em branco"} · certa {i.gabarito}
                </span>
              </button>
              {abertas[i.ordem] && (
                <div className="px-4 pb-4 space-y-3">
                  <p className="text-slate-200 text-sm whitespace-pre-line">{i.enunciado}</p>
                  {(["A", "B", "C", "D"] as const).map((l) => (
                    <div key={l} className={`text-sm rounded px-3 py-2 border ${
                      l === i.gabarito ? "border-green-500 bg-green-900/30 text-green-100"
                        : l === i.resposta ? "border-red-500 bg-red-900/30 text-red-100" : "border-slate-700 text-slate-400"}`}>
                      <strong>{l})</strong> {i.alternativas[l]}
                    </div>
                  ))}
                  <p className="text-slate-300 text-sm whitespace-pre-line border-l-4 border-indigo-500 pl-3">{i.explicacao}</p>
                  {i.referencia && <p className="text-slate-500 text-xs">Referência: {i.referencia}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return <div className="text-slate-400 text-sm">Estado desconhecido: {est.status}</div>;
}
