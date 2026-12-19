"use client";

import { useEffect, useId, useRef, useState } from "react";
import { apiGet, apiPost } from "@/lib/tego-api";
import { dataBR } from "@/lib/datas";
import { cpfBR, type Paciente, type PacienteEscolhida } from "@/lib/pacientes";

interface Props {
  id?: string;
  value: PacienteEscolhida;
  onChange: (p: PacienteEscolhida) => void;
  escuro?: boolean;
  placeholder?: string;
}

/** Busca no cadastro enquanto digita. Também aceita só o nome, sem ficha. */
export function PacienteBusca({ id, value, onChange, escuro, placeholder = "Busque por nome, CPF ou telefone" }: Props) {
  const [lista, setLista] = useState<Paciente[]>([]);
  const [aberto, setAberto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [cadastrando, setCadastrando] = useState(false);
  const [erro, setErro] = useState("");
  const [ativo, setAtivo] = useState(-1);
  const caixa = useRef<HTMLDivElement>(null);
  const listaId = useId();

  useEffect(() => {
    if (!aberto || value.id) return;
    let vale = true;                       // descarta resposta atrasada de busca antiga
    setBuscando(true);
    const t = setTimeout(async () => {
      try {
        const r = await apiGet<{ pacientes: Paciente[] }>(
          `/api/pacientes/lista?limite=8&busca=${encodeURIComponent(value.nome.trim())}`);
        if (vale) { setLista(r.pacientes ?? []); setErro(""); setAtivo(-1); }
      } catch (e) {
        if (vale) { setLista([]); setErro(e instanceof Error ? e.message : "Não foi possível buscar."); }
      } finally { if (vale) setBuscando(false); }
    }, 250);
    return () => { vale = false; clearTimeout(t); };
  }, [value.nome, value.id, aberto]);

  useEffect(() => {
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, []);

  function escolher(p: Paciente) {
    onChange({ id: p.id, nome: p.nome });
    setAberto(false);
  }

  async function cadastrar() {
    setCadastrando(true); setErro("");
    try {
      escolher((await apiPost<{ paciente: Paciente }>("/api/pacientes/criar", { nome: value.nome.trim() })).paciente);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível cadastrar.");
    } finally { setCadastrando(false); }
  }

  function tecla(e: React.KeyboardEvent) {
    if (e.key === "Escape" || e.key === "Tab") setAberto(false);
    if (!aberto || !lista.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((a) => Math.min(a + 1, lista.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((a) => Math.max(a - 1, 0)); }
    if (e.key === "Enter" && ativo >= 0) { e.preventDefault(); escolher(lista[ativo]); }
  }

  const nome = value.nome.trim();
  const c = escuro
    ? { input: "bg-slate-700 border-slate-600 text-white placeholder-slate-500", menu: "bg-slate-800 border-slate-600 text-white", item: "hover:bg-slate-700", sel: "bg-slate-700", fraco: "text-slate-400", ok: "text-green-400", acao: "text-pink-300 border-slate-700" }
    : { input: "bg-white border-slate-200 text-slate-800", menu: "bg-white border-slate-200 text-slate-800", item: "hover:bg-pink-50", sel: "bg-pink-50", fraco: "text-slate-500", ok: "text-green-700", acao: "text-pink-700 border-slate-100" };

  return (
    <div ref={caixa} className="relative">
      <input id={id} value={value.nome} maxLength={200} placeholder={placeholder} autoComplete="off"
        role="combobox" aria-expanded={aberto} aria-controls={listaId} aria-label="Paciente"
        aria-activedescendant={ativo >= 0 ? `${listaId}-${ativo}` : undefined}
        onFocus={() => setAberto(true)} onKeyDown={tecla}
        onChange={(e) => { onChange({ id: null, nome: e.target.value }); setAberto(true); }}
        className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400 ${c.input}`} />

      {value.id
        ? <p className={`text-xs mt-1 ${c.ok}`}>✓ Ligada à ficha da paciente</p>
        : nome && !aberto && <p className={`text-xs mt-1 ${c.fraco}`}>Sem ficha: só o nome será gravado.</p>}

      {aberto && !value.id && (
        <div className={`absolute z-40 left-0 right-0 mt-1 border rounded-lg shadow-lg max-h-72 overflow-y-auto ${c.menu}`}>
          <ul id={listaId} role="listbox">
            {lista.map((p, i) => (
              <li key={p.id} id={`${listaId}-${i}`} role="option" aria-selected={i === ativo}
                onMouseDown={(e) => { e.preventDefault(); escolher(p); }}
                className={`px-3 py-2 cursor-pointer text-sm ${c.item} ${i === ativo ? c.sel : ""}`}>
                <div className="font-medium">{p.nome}</div>
                <div className={`text-xs ${c.fraco}`}>
                  {[p.data_nascimento && `${dataBR(p.data_nascimento)} (${p.idade} anos)`, cpfBR(p.cpf), p.telefone]
                    .filter(Boolean).join(" · ") || "Ficha só com o nome"}
                </div>
              </li>
            ))}
          </ul>
          {!lista.length && !erro && (
            <p className={`px-3 py-2 text-xs ${c.fraco}`}>
              {buscando ? "Buscando…" : nome ? "Nenhuma paciente encontrada." : "Nenhuma paciente cadastrada ainda."}
            </p>
          )}
          {erro && <p className="px-3 py-2 text-xs text-red-500">{erro}</p>}
          {/\p{L}{2}/u.test(nome) && !buscando && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={cadastrar} disabled={cadastrando}
              className={`w-full text-left px-3 py-2 text-sm font-medium border-t ${c.acao} ${c.item}`}>
              {cadastrando ? "Cadastrando…" : `+ Cadastrar “${nome}”`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
