"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Rodape, { SLOGAN } from "@/components/Rodape";

type Msg = { role: "medico" | "paciente" | "sistema"; texto: string; ts: string };

// Sala de espera + videochamada
// O iframe do Jitsi é embutido assim que o médico admite a paciente.
// Para Daily.co, troca-se o src do iframe pelo link da sala Daily.

export default function SalaPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const token = params?.token as string;
  const isMedico = searchParams?.get("medico") === "true";

  const [fase, setFase] = useState<"espera" | "chamada" | "encerrada">("espera");
  const [notas, setNotas] = useState("");
  const [chat, setChat] = useState<Msg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [micAtivo, setMicAtivo] = useState(true);
  const [camAtiva, setCamAtiva] = useState(true);
  const [painelNotas, setPainelNotas] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [avisoNotas, setAvisoNotas] = useState("");
  const [linkInvalido, setLinkInvalido] = useState("");
  const jitsiBoxRef = useRef<HTMLDivElement>(null);
  const jitsiApiRef = useRef<any>(null);
  const [videoErro, setVideoErro] = useState("");
  const [linkMeet, setLinkMeet] = useState<string | null>(null);

  // A consulta pode usar o Google Meet do médico em vez do Jitsi
  useEffect(() => {
    if (!token) return;
    fetch(`/api/teleconsulta/sala-info/${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.link_video) setLinkMeet(d.link_video); })
      .catch(() => {});
  }, [token]);

  // URL do Jitsi — em produção vem do backend via /api/teleconsulta/espera
  const jitsiRoom = `pepmh2-${token?.slice(0, 12)}`;
  const jitsiUrl = `https://meet.jit.si/${jitsiRoom}#userInfo.displayName="${isMedico ? "Médico" : "Paciente"}"&config.startWithAudioMuted=false&config.startWithVideoMuted=false&interfaceConfig.SHOW_JITSI_WATERMARK=false&interfaceConfig.SHOW_BRAND_WATERMARK=false&interfaceConfig.DEFAULT_REMOTE_DISPLAY_NAME=Paciente`;

  // Videochamada pela API oficial do Jitsi: assim microfone, câmera e chat controlam a chamada de verdade
  useEffect(() => {
    if (fase !== "chamada" || linkMeet || !jitsiBoxRef.current) return;
    let cancelado = false;
    const iniciar = () => {
      const W = window as any;
      if (cancelado || !W.JitsiMeetExternalAPI || !jitsiBoxRef.current) return;
      const api = new W.JitsiMeetExternalAPI("meet.jit.si", {
        roomName: jitsiRoom,
        parentNode: jitsiBoxRef.current,
        width: "100%", height: "100%",
        userInfo: { displayName: isMedico ? "Médico" : "Paciente" },
        configOverwrite: { startWithAudioMuted: false, startWithVideoMuted: false, prejoinPageEnabled: false },
        interfaceConfigOverwrite: { SHOW_JITSI_WATERMARK: false, SHOW_BRAND_WATERMARK: false, DEFAULT_REMOTE_DISPLAY_NAME: isMedico ? "Paciente" : "Médico" },
      });
      jitsiApiRef.current = api;
      api.addListener("audioMuteStatusChanged", (e: any) => setMicAtivo(!e.muted));
      api.addListener("videoMuteStatusChanged", (e: any) => setCamAtiva(!e.muted));
      api.addListener("incomingMessage", (e: any) =>
        setChat((c) => [...c, { role: isMedico ? "paciente" : "medico", texto: String(e.message || ""), ts: new Date().toISOString() }]));
      api.addListener("readyToClose", () => setFase("encerrada"));
    };
    const W = window as any;
    if (W.JitsiMeetExternalAPI) iniciar();
    else {
      const sc = document.createElement("script");
      sc.src = "https://meet.jit.si/external_api.js";
      sc.async = true;
      sc.onload = iniciar;
      sc.onerror = () => setVideoErro("Não consegui carregar o vídeo aqui. Use o botão “Abrir em nova aba”.");
      document.body.appendChild(sc);
    }
    return () => { cancelado = true; try { jitsiApiRef.current?.dispose(); } catch {} jitsiApiRef.current = null; };
  }, [fase, jitsiRoom, isMedico, linkMeet]);

  // Simulação: médico inicia sala automaticamente
  useEffect(() => {
    if (isMedico) {
      setTimeout(() => {
        setChat((c) => [...c, { role: "sistema", texto: "Sala aberta. Aguardando paciente...", ts: new Date().toISOString() }]);
      }, 800);
    } else {
      setChat((c) => [...c, { role: "sistema", texto: "Você está na sala de espera. O médico será notificado.", ts: new Date().toISOString() }]);
      // Avisa o consultório que a paciente chegou (e confere se o link vale)
      fetch("/api/teleconsulta/espera/entrar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ link_token: token, nome_pac: "Paciente" }),
      }).then(async (r) => {
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          setLinkInvalido(d.detail || "Link inválido ou expirado.");
        }
      }).catch(() => {});
    }
  }, [isMedico]);

  function status(novo: string) {
    if (!isMedico) return;
    fetch("/api/teleconsulta/status", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teleconsulta_id: token, novo_status: novo }),
    }).catch(() => {});
  }

  function entrarChamada() {
    status("em_andamento");
    setFase("chamada");
    setChat((c) => [...c, { role: "sistema", texto: "Conexão iniciada.", ts: new Date().toISOString() }]);
  }

  function encerrar() {
    if (isMedico && notas.trim()) salvarNotas();
    status("encerrada");
    setFase("encerrada");
    setChat((c) => [...c, { role: "sistema", texto: "Teleconsulta encerrada.", ts: new Date().toISOString() }]);
  }

  function enviarChat() {
    if (!chatInput.trim()) return;
    const api = jitsiApiRef.current;
    if (!api) {
      setChat((c) => [...c, { role: "sistema", texto: linkMeet ? "Nesta consulta, use o chat do próprio Google Meet." : "O chat funciona depois que a videochamada abre.", ts: new Date().toISOString() }]);
      return;
    }
    try { api.executeCommand("sendChatMessage", chatInput); } catch {}
    setChat((c) => [...c, { role: isMedico ? "medico" : "paciente", texto: chatInput, ts: new Date().toISOString() }]);
    setChatInput("");
  }

  async function salvarNotas() {
    setAvisoNotas("Salvando…");
    try {
      const r = await fetch("/api/teleconsulta/notas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teleconsulta_id: token, notas }),
      });
      const d = await r.json().catch(() => ({}));
      setAvisoNotas(r.ok ? "Notas salvas ✓" : (d.detail || "As notas não foram salvas."));
    } catch {
      setAvisoNotas("Sem conexão: as notas não foram salvas.");
    }
  }

  if (linkInvalido && !isMedico) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6">
        <div className="text-center space-y-3 max-w-sm">
          <div className="text-5xl">🔗</div>
          <h2 className="text-white text-xl font-semibold">Não foi possível entrar</h2>
          <p className="text-slate-400 text-sm">{linkInvalido}</p>
        </div>
        <Rodape style={{ color: '#cbd5e1', padding: '1rem' }} />
      </div>
    );
  }

  if (fase === "encerrada") {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center">
        <div className="text-center space-y-4">
          <div className="text-5xl">✅</div>
          <h2 className="text-white text-xl font-semibold">Teleconsulta encerrada</h2>
          {isMedico && notas && (
            <div className="bg-slate-800 rounded-xl p-4 max-w-md text-left">
              <div className="text-xs text-slate-400 mb-2">Notas da consulta</div>
              <p className="text-slate-300 text-sm whitespace-pre-line">{notas}</p>
            </div>
          )}
          <div className="flex gap-3 justify-center">
            {isMedico && (
              <a href="/prontuario" className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-sm">
                Registrar prontuário
              </a>
            )}
            <a href={isMedico ? "/teleconsulta" : "/"} className="bg-slate-700 hover:bg-slate-600 text-slate-300 px-4 py-2 rounded-lg text-sm">
              Sair
            </a>
          </div>
        </div>
        <Rodape style={{ color: '#cbd5e1', padding: '1rem' }} />
      </div>
    );
  }

  return (
    <div className="h-screen bg-slate-900 flex flex-col overflow-hidden">
      {/* Barra superior */}
      <div className="bg-slate-800 border-b border-slate-700 px-4 py-2 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-white font-semibold text-sm">
            📹 TEGO AprovaIA · Teleconsulta
            <small className="block text-slate-300 font-normal text-xs">{SLOGAN}</small>
          </span>
          {fase === "chamada" && (
            <span className="flex items-center gap-1 text-green-400 text-xs">
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              Em andamento
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isMedico && (
            <button
              onClick={() => setPainelNotas(!painelNotas)}
              className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                painelNotas ? "bg-indigo-600 border-indigo-500 text-white" : "border-slate-600 text-slate-400 hover:text-white"
              }`}
            >
              📋 Notas
            </button>
          )}
          {fase === "chamada" && (
            <button onClick={encerrar} className="bg-red-600 hover:bg-red-500 text-white text-xs px-3 py-1.5 rounded-lg">
              Encerrar
            </button>
          )}
        </div>
      </div>

      {/* Conteúdo principal */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sala de espera (antes de iniciar) */}
        {fase === "espera" && (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center space-y-5 max-w-sm">
              <div className="text-5xl">{isMedico ? "👩‍⚕️" : "🏥"}</div>
              <h2 className="text-white text-xl font-semibold">
                {isMedico ? "Sala de espera" : "Aguardando médico..."}
              </h2>
              {!isMedico && (
                <>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Motivo da consulta (opcional)</label>
                    <textarea
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      rows={2}
                      placeholder="Descreva brevemente o motivo..."
                      className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <p className="text-slate-400 text-sm">
                    Certifique-se de que sua câmera e microfone estão funcionando.
                  </p>
                </>
              )}
              {isMedico && (
                <div className="space-y-2">
                  <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 text-sm text-slate-300">
                    Token: <span className="text-indigo-400 font-mono">{token?.slice(0, 12)}…</span>
                  </div>
                  <p className="text-slate-400 text-xs">Compartilhe o link com a paciente e aguarde ela entrar.</p>
                </div>
              )}
              <button
                onClick={entrarChamada}
                className="w-full bg-green-600 hover:bg-green-500 text-white py-3 rounded-xl font-medium transition-colors"
              >
                {isMedico ? "📹 Abrir videochamada" : "📹 Entrar na consulta"}
              </button>
            </div>
          </div>
        )}

        {/* Videochamada */}
        {fase === "chamada" && (
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
            {/* Vídeo Jitsi */}
            <div className="flex-1 relative bg-black min-h-[55vh]">
              {linkMeet ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
                  <div className="text-5xl">🎥</div>
                  <p className="text-white text-lg font-semibold">Esta consulta é pelo Google Meet</p>
                  <p className="text-slate-400 text-sm max-w-xs">
                    O Google não deixa o Meet abrir dentro de outro site. Toque no botão: ele abre no app do Meet ou no navegador.
                  </p>
                  <a href={linkMeet} target="_blank" rel="noreferrer"
                     className="bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-xl font-medium">
                    Entrar no Google Meet ↗
                  </a>
                  <button onClick={() => setLinkMeet(null)} className="text-slate-300 text-sm underline mt-2">
                    Problema com o Meet? Usar o Jitsi aqui mesmo
                  </button>
                  <p className="text-slate-500 text-xs max-w-xs">A outra pessoa precisa tocar nessa mesma opção para vocês se encontrarem no Jitsi.</p>
                </div>
              ) : (
                <div ref={jitsiBoxRef} className="w-full h-full" title="Teleconsulta TEGO AprovaIA" />
              )}
              {videoErro && <div className="absolute top-14 left-3 right-3 bg-amber-100 text-amber-900 text-sm rounded-lg p-2">{videoErro}</div>}
              {!linkMeet && <a href={jitsiUrl} target="_blank" rel="noreferrer"
                 className="absolute top-3 right-3 bg-slate-900/80 text-white text-xs rounded-lg px-3 py-1.5">
                Abrir em nova aba ↗
              </a>}

              {/* Controles flutuantes */}
              <div className={`${linkMeet ? "hidden " : ""}absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-3 bg-slate-900/80 backdrop-blur rounded-2xl px-4 py-2`}>
                <button
                  onClick={() => jitsiApiRef.current?.executeCommand("toggleAudio")}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-lg transition-colors ${
                    micAtivo ? "bg-slate-700 hover:bg-slate-600" : "bg-red-600 hover:bg-red-500"
                  }`}
                >
                  {micAtivo ? "🎤" : "🔇"}
                </button>
                <button
                  onClick={() => jitsiApiRef.current?.executeCommand("toggleVideo")}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-lg transition-colors ${
                    camAtiva ? "bg-slate-700 hover:bg-slate-600" : "bg-red-600 hover:bg-red-500"
                  }`}
                >
                  {camAtiva ? "📹" : "📵"}
                </button>
                <button
                  onClick={encerrar}
                  className="w-10 h-10 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-lg"
                >
                  📵
                </button>
              </div>
            </div>

            {/* Painel lateral */}
            <div className="w-full md:w-72 h-64 md:h-auto bg-slate-800 border-t md:border-t-0 md:border-l border-slate-700 flex flex-col">
              {/* Chat */}
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="px-3 py-2 border-b border-slate-700 text-xs text-slate-400 font-medium">
                  Chat
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {chat.map((m, i) => (
                    <div key={i} className={m.role === "sistema" ? "text-center" : ""}>
                      {m.role === "sistema" ? (
                        <span className="text-xs text-slate-500 italic">{m.texto}</span>
                      ) : (
                        <div className={`flex ${m.role === (isMedico ? "medico" : "paciente") ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[80%] rounded-xl px-3 py-2 text-xs ${
                            m.role === (isMedico ? "medico" : "paciente")
                              ? "bg-indigo-700 text-white"
                              : "bg-slate-700 text-slate-200"
                          }`}>
                            {m.texto}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="p-2 border-t border-slate-700 flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && enviarChat()}
                    placeholder="Escreva e toque em →" aria-label="Mensagem"
                    className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                  <button onClick={enviarChat} className="bg-indigo-600 text-white px-2 rounded-lg text-xs">→</button>
                </div>
              </div>

              {/* Notas (apenas médico) */}
              {isMedico && painelNotas && (
                <div className="border-t border-slate-700 p-3 space-y-2">
                  <div className="text-xs text-slate-400 font-medium">📋 Notas da consulta</div>
                  <textarea
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    rows={5}
                    placeholder="Queixa, exame físico, conduta..."
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2 py-2 text-xs text-white placeholder-slate-500 resize-none focus:outline-none"
                  />
                  <button
                    onClick={salvarNotas}
                    className="w-full bg-slate-600 hover:bg-slate-500 text-slate-200 py-1.5 rounded-lg text-xs"
                  >
                    Salvar notas
                  </button>
                  {avisoNotas && <p className="text-xs text-slate-400 mt-1 text-center">{avisoNotas}</p>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {/* Durante a chamada o rodapé sai para não tirar espaço do vídeo */}
      {fase === "espera" && <Rodape style={{ color: '#cbd5e1', padding: '.75rem 1rem', flexShrink: 0 }} />}
    </div>
  );
}
