"use client";

import { dataHoraBR } from "@/lib/datas";
import { useEffect, useState } from "react";
import { Campo } from "@/components/Campo";
import { Esqueleto } from "@/components/Esqueleto";
import { useDados } from "@/lib/dados";
import { ProntuarioForm } from "@/components/ProntuarioForm";
import { SoapViewer } from "@/components/SoapViewer";
import { apiGet, apiPost } from "@/lib/tego-api";
import type { PacienteEscolhida } from "@/lib/pacientes";

type Dados = { texto: string; tipo: string; paciente: PacienteEscolhida; historico?: Record<string, unknown> };
type Item = { id: string; paciente_nome: string | null; tipo: string; resumo: string; created_at: string };
type Completo = Item & { texto_livre: string; soap: string | null };

const TIPO_LABEL: Record<string, string> = {
  ginecologica: "Ginecológica", pre_natal: "Pré-natal", pos_parto: "Pós-parto", urgencia: "Urgência",
  retorno: "Retorno", oncologia: "Oncologia", reproducao_humana: "Reprodução humana",
};

export default function ProntuarioPage() {
  const [soap, setSoap] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fonte, setFonte] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<Dados | null>(null);
  const [salvo, setSalvo] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaPronta, setBuscaPronta] = useState("");       // espera a pessoa parar de digitar
  const [aberto, setAberto] = useState<Completo | null>(null);

  useEffect(() => { const t = setTimeout(() => setBuscaPronta(busca.trim()), 250); return () => clearTimeout(t); }, [busca]);
  const { dados, erro: erroLista, carregando, recarregar } = useDados<{ prontuarios: Item[] }>(
    `/api/prontuario/lista${buscaPronta ? `?busca=${encodeURIComponent(buscaPronta)}` : ""}`);
  const lista = dados?.prontuarios ?? [];

  async function gerarSoap(dados: Dados) {
    setLoading(true); setSoap(null); setSalvo(null); setErro(""); setUltimo(dados);
    try {
      const json = await apiPost<{ soap: string; fonte: string }>("/api/ia/soap", {
        texto_livre: dados.texto, tipo_consulta: dados.tipo, historico: dados.historico,
      });
      setSoap(json.soap); setFonte(json.fonte);
    } catch (e) {
      setSoap(null);
      setErro(e instanceof Error ? e.message : "Erro ao conectar com a IA.");
    } finally {
      setLoading(false);
    }
  }

  async function salvar() {
    if (!ultimo) return;
    setSalvando(true); setErro("");
    try {
      const r = await apiPost<{ id: string }>("/api/prontuario/criar", {
        paciente_id: ultimo.paciente.id, paciente_nome: ultimo.paciente.nome, tipo: ultimo.tipo, texto_livre: ultimo.texto,
        historico: ultimo.historico, soap, fonte,
      });
      setSalvo(r.id);
      recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally { setSalvando(false); }
  }

  async function abrir(id: string) {
    try { setAberto(await apiGet<Completo>(`/api/prontuario/${id}`)); }
    catch (e) { setErro(e instanceof Error ? e.message : "Erro ao abrir o prontuário."); }
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Prontuário + IA</h1>
            <p className="text-slate-500 text-sm">Prontuário inteligente de Ginecologia e Obstetrícia</p>
          </div>
          {fonte && fonte !== "unavailable" && (
            <span className="text-xs px-3 py-1 rounded-full font-medium bg-blue-100 text-blue-700">
              🔵 Gemini
            </span>
          )}
        </div>

        {erro && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{erro}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ProntuarioForm onSubmit={gerarSoap} loading={loading} />
          <div className="space-y-3">
            {soap && fonte !== "unavailable" && (
              <div role="note" className="bg-amber-50 border-2 border-amber-400 text-amber-900 rounded-lg px-4 py-3 text-sm">
                <strong className="block">⚠️ Texto gerado por IA: revise antes de salvar</strong>
                O médico responsável precisa conferir e validar todo o conteúdo. A IA pode errar ou omitir informações.
              </div>
            )}
            <SoapViewer soap={soap} loading={loading} />
            {soap && fonte !== "unavailable" && (
              <div className="flex items-center gap-3 flex-wrap">
                <button onClick={salvar} disabled={salvando || !!salvo}
                  className="bg-pink-600 hover:bg-pink-500 disabled:bg-slate-300 text-white px-4 py-2 rounded-lg text-sm font-medium">
                  {salvo ? "Salvo no prontuário ✓" : salvando ? "Salvando…" : "💾 Salvar no prontuário"}
                </button>
                <span className="text-xs text-slate-700">Paciente: <b>{ultimo?.paciente.nome.trim() || "não identificada"}</b></span>
                <span className="text-xs text-amber-900 font-medium">Salve só depois da revisão do médico responsável.</span>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-3">
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <h2 className="font-semibold text-slate-700 text-lg">🗂️ Meus prontuários</h2>
            <Campo rotulo="Buscar prontuários">
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Paciente ou texto"
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm min-w-[220px]" />
            </Campo>
          </div>
          {carregando && <Esqueleto linhas={3} />}
          {erroLista && <p role="alert" className="text-sm text-red-700">{erroLista}</p>}
          {dados && lista.length === 0 && <p className="text-sm text-slate-500">{buscaPronta ? "Nenhum prontuário encontrado com essa busca." : "Nenhum prontuário salvo ainda."}</p>}
          {lista.map((p) => (
            <button key={p.id} onClick={() => abrir(p.id)}
              className="w-full text-left border border-slate-100 hover:border-pink-200 rounded-lg px-4 py-3">
              <div className="flex justify-between gap-3 text-sm">
                <strong className="text-slate-700">{p.paciente_nome || "Paciente não identificada"}</strong>
                <span className="text-slate-400 text-xs">
                  {TIPO_LABEL[p.tipo] ?? p.tipo} · {dataHoraBR(p.created_at)}
                </span>
              </div>
              <div className="text-xs text-slate-500 truncate mt-0.5">{p.resumo}</div>
            </button>
          ))}
        </div>
      </div>

      {aberto && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setAberto(null)} role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setAberto(null)} aria-label="Fechar" className="absolute top-3 right-4 text-slate-400 hover:text-slate-700 text-2xl">×</button>
            <h3 className="font-semibold text-slate-800 text-lg pr-8">{aberto.paciente_nome || "Paciente não identificada"}</h3>
            <p className="text-xs text-slate-400 mb-4">
              {TIPO_LABEL[aberto.tipo] ?? aberto.tipo} · {dataHoraBR(aberto.created_at)}
            </p>
            <h4 className="text-sm font-semibold text-slate-600">Relato</h4>
            <p className="text-sm text-slate-700 whitespace-pre-line mb-4">{aberto.texto_livre}</p>
            {aberto.soap && (<><h4 className="text-sm font-semibold text-slate-600">SOAP</h4>
              <p className="text-sm text-slate-700 whitespace-pre-line">{aberto.soap}</p></>)}
          </div>
        </div>
      )}
    </div>
  );
}
