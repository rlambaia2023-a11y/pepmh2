"use client";

import { useEffect, useState } from "react";
import { Campo } from "@/components/Campo";
import { Esqueleto } from "@/components/Esqueleto";
import { useDados } from "@/lib/dados";
import Link from "next/link";
import { CampoData, CampoHora } from "@/components/CampoData";
import { dataBR, horaBR, paraInstante, proximaHoraCheia } from "@/lib/datas";
import { apiGet, apiPost } from "@/lib/tego-api";
import { PacienteBusca } from "@/components/pacientes/PacienteBusca";
import type { PacienteEscolhida } from "@/lib/pacientes";

type Sessao = {
  id: string;
  paciente: string;
  agendada_para: string;
  status: string;
  link_token: string;
  provider: string;
};

const STATUS_LABEL: Record<string, { label: string; cor: string }> = {
  agendada:         { label: "Agendada",          cor: "text-slate-400" },
  sala_aberta:      { label: "Sala aberta",        cor: "text-yellow-400" },
  paciente_aguarda: { label: "Paciente aguarda",   cor: "text-orange-400 animate-pulse" },
  em_andamento:     { label: "Em andamento",       cor: "text-green-400" },
  encerrada:        { label: "Encerrada",          cor: "text-slate-500" },
  cancelada:        { label: "Cancelada",          cor: "text-red-400" },
};

type Atendimento = {
  id: string; paciente_nome: string; data_hora: string; status: string | null;
  link_token: string | null; link_sala: string | null; link_video?: string | null;
};

function paraSessao(a: Atendimento): Sessao {
  return {
    id: a.id, paciente: a.paciente_nome, agendada_para: a.data_hora,
    status: a.status === "realizado" ? "encerrada" : (a.status || "agendada"),
    link_token: a.link_token || "", provider: a.link_video ? "Google Meet" : "Jitsi",
  };
}

export default function TeleconsultaPage() {
  // Teleconsultas reais do médico logado (antes eram exemplos fixos no código)
  const { dados, erro: erroLista, carregando, recarregar: carregar } = useDados<{ atendimentos: Atendimento[] }>("/api/teleconsulta/atendimentos");
  const sessoes = (dados?.atendimentos ?? []).filter((a) => a.link_token).map(paraSessao);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState("");
  const [copiado, setCopiado] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(carregar, 20000);   // avisa quando a paciente entra na sala de espera
    return () => clearInterval(t);
  }, [carregar]);
  const [novoPaciente, setNovoPaciente] = useState<PacienteEscolhida>({ id: null, nome: "" });
  const [quando, setQuando] = useState(proximaHoraCheia);

  // Link do Google Meet do médico: fica guardado neste aparelho para as próximas consultas
  const [linkMeet, setLinkMeet] = useState("");
  useEffect(() => {
    let salvo = "";
    try { salvo = localStorage.getItem("mt_link_meet") || ""; } catch {}
    if (salvo) { setLinkMeet(salvo); return; }
    apiGet<{ link_meet: string | null }>("/api/video/link-padrao")
      .then((d) => { if (d?.link_meet) setLinkMeet(d.link_meet); }).catch(() => {});
  }, []);

  async function criarSessao() {
    if (!novoPaciente.nome.trim()) return;
    if (!quando.dia || !quando.hora) { setErro("Confira a data (dd/mm/aaaa) e a hora (hh:mm, 24h)."); return; }
    setCriando(true); setErro("");
    try {
      await apiPost("/api/teleconsulta/criar", {
        nome_pac: novoPaciente.nome.trim(),
        paciente_id: novoPaciente.id,
        agendada_para: paraInstante(quando.dia, quando.hora),
        link_meet: linkMeet.trim() || null,
      });
      try { localStorage.setItem("mt_link_meet", linkMeet.trim()); } catch {}
      setNovoPaciente({ id: null, nome: "" });
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a sala.");
    } finally {
      setCriando(false);
    }
  }

  function abrirSala(sessao: Sessao) {
    apiPost("/api/teleconsulta/status", { teleconsulta_id: sessao.id, novo_status: "sala_aberta" }).then(carregar).catch(() => {});
    window.open(`/teleconsulta/sala/${sessao.link_token}?medico=true`, "_blank");
  }

  async function mudarStatus(sessao: Sessao, novo: string) {
    try {
      await apiPost("/api/teleconsulta/status", { teleconsulta_id: sessao.id, novo_status: novo });
      await carregar();
    } catch (e) { setErro(e instanceof Error ? e.message : "Erro ao atualizar."); }
  }

  const aguardando = sessoes.filter((s) => s.status === "paciente_aguarda");

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* Navbar */}
      <nav className="bg-slate-800 border-b border-slate-700 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-slate-300 hover:text-white text-sm whitespace-nowrap">← Início</Link>
          <span className="text-slate-600">|</span>
          <h1 className="text-white font-semibold whitespace-nowrap">📹 Teleconsulta</h1>
        </div>
        <span className="text-xs text-slate-500">WebRTC · LGPD-compliant</span>
      </nav>

      <div className="max-w-4xl mx-auto p-3 sm:p-5 space-y-5">
        {(erro || erroLista) && <div role="alert" className="bg-red-900/40 border border-red-700 text-red-200 text-sm rounded-lg px-3 py-2">{erro || erroLista}</div>}
        {/* Alerta: pacientes aguardando */}
        {aguardando.length > 0 && (
          <div className="bg-orange-900/30 border border-orange-500/50 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-orange-400 text-xl animate-pulse">🔔</span>
              <div>
                <div className="text-orange-300 font-semibold text-sm">
                  {aguardando.length} paciente{aguardando.length > 1 ? "s" : ""} aguardando na sala de espera
                </div>
                <div className="text-orange-400/70 text-xs">
                  {aguardando.map((s) => s.paciente).join(", ")}
                </div>
              </div>
            </div>
            <button
              onClick={() => abrirSala(aguardando[0])}
              className="bg-orange-600 hover:bg-orange-500 text-white px-4 py-2 rounded-lg text-sm font-medium"
            >
              Atender agora →
            </button>
          </div>
        )}

        {/* Nova sessão */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-5">
          <h2 className="text-white font-semibold mb-4">Nova teleconsulta</h2>
          <div className="flex gap-3 flex-wrap items-start">
            <div className="flex-[2] min-w-[200px]">
              <label htmlFor="tc-paciente" className="block text-xs text-slate-300 mb-1">Paciente</label>
              <PacienteBusca id="tc-paciente" value={novoPaciente} onChange={setNovoPaciente} escuro />
            </div>
            <div className="w-32">
              <label htmlFor="tc-data" className="block text-xs text-slate-300 mb-1">Data</label>
              <CampoData id="tc-data" value={quando.dia} onChange={(dia) => setQuando((q) => ({ ...q, dia }))}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div className="w-20">
              <label htmlFor="tc-hora" className="block text-xs text-slate-300 mb-1">Hora (24h)</label>
              <CampoHora id="tc-hora" value={quando.hora} onChange={(hora) => setQuando((q) => ({ ...q, hora }))}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <button
              onClick={criarSessao}
              disabled={criando || !novoPaciente.nome.trim()}
              className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors mt-5"
            >
              {criando ? "Criando..." : "Criar sala"}
            </button>
          </div>
          <Campo escuro rotulo="Link do seu Google Meet (opcional)" className="mt-3"><input
            value={linkMeet}
            onChange={(e) => setLinkMeet(e.target.value)}
            placeholder="https://meet.google.com/abc-defg-hij"
            inputMode="url"
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          /></Campo>
          <p className="text-xs text-slate-500 mt-1">
            Com o link, a paciente entra pela sala de espera do sistema e, quando você admitir, abre o Google Meet. Sem link, usamos o Jitsi.
          </p>
        </div>

        {/* Lista de sessões */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-700">
            <h2 className="text-white font-semibold">Sessões</h2>
          </div>
          <div className="divide-y divide-slate-700/50">
            {sessoes.map((s) => {
              const st = STATUS_LABEL[s.status] ?? { label: s.status, cor: "text-slate-400" };
              const hora = horaBR(s.agendada_para);
              const data = dataBR(s.agendada_para);
              const linkPac = `/teleconsulta/sala/${s.link_token}`;

              return (
                <div key={s.id} className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                  <div className="sm:flex-1 min-w-0">
                    <div className="text-white font-medium break-words sm:truncate">{s.paciente}</div>
                    <div className="text-slate-400 text-xs mt-0.5">
                      {data} às {hora} · {s.provider}
                    </div>
                  </div>

                  <div className={`text-xs font-medium ${st.cor} whitespace-nowrap`}>
                    ● {st.label}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Botão copiar link da paciente */}
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(`${window.location.origin}${linkPac}`);
                        setCopiado(s.id); setTimeout(() => setCopiado(null), 2000);
                      }}
                      title="Copiar link da paciente"
                      className="text-xs text-slate-400 hover:text-white border border-slate-600 px-2 py-1.5 rounded-lg transition-colors"
                    >
                      {copiado === s.id ? "Copiado ✓" : "🔗 Link"}
                    </button>
                    {["sala_aberta", "em_andamento", "paciente_aguarda"].includes(s.status) && (
                      <button onClick={() => mudarStatus(s, "encerrada")}
                        className="text-xs text-slate-300 hover:text-white border border-slate-600 px-2 py-1.5 rounded-lg">
                        Encerrar
                      </button>
                    )}
                    {s.status === "agendada" && (
                      <button onClick={() => confirm("Cancelar esta teleconsulta?") && mudarStatus(s, "cancelada")}
                        className="text-xs text-red-300 hover:text-red-200 border border-red-800 px-2 py-1.5 rounded-lg">
                        Cancelar
                      </button>
                    )}

                    {/* Abrir sala */}
                    {["agendada", "sala_aberta", "paciente_aguarda"].includes(s.status) && (
                      <button
                        onClick={() => abrirSala(s)}
                        className="bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                      >
                        {s.status === "paciente_aguarda" ? "⚡ Atender" : "📹 Abrir sala"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {carregando && <div className="p-5"><Esqueleto escuro linhas={3} /></div>}
            {dados && sessoes.length === 0 && (
              <div className="p-8 text-center text-slate-500 text-sm">
                Nenhuma teleconsulta agendada
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
