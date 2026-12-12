'use client';
import React, { useEffect, useState } from 'react';

interface Sala {
  sala_id?: string;
  jitsi_room_id?: string;
  url: string;
  nome: string;
  max_participantes: number;
  principal?: boolean;
  criada_por_nome?: string;
  provedor?: string;
  url_meet?: string | null;
  url_jitsi?: string | null;
  id?: string | null;
  db_id?: string | null;
}

interface User { nome: string; role: string; }

export default function MentoriaPage() {
  const [user, setUser] = useState<User | null>(null);
  const [salaAtiva, setSalaAtiva] = useState<Sala | null>(null);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [nomeSala, setNomeSala] = useState('Sala de Mentoria TEGO');
  const [criando, setCriando] = useState(false);
  const [modo, setModo] = useState<'meet' | 'jitsi'>('jitsi');
  const [linkMeet, setLinkMeet] = useState('');
  const [erroSala, setErroSala] = useState('');
  useEffect(() => {
    let salvo = '';
    try { salvo = localStorage.getItem('mt_link_meet_mentoria') || ''; } catch {}
    if (salvo) { setLinkMeet(salvo); return; }
    const token = localStorage.getItem('mt_token');
    if (!token) return;
    fetch('/api/video/link-padrao', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d?.link_meet) setLinkMeet(d.link_meet); }).catch(() => {});
  }, []);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const raw = localStorage.getItem('mt_user');
    if (raw) setUser(JSON.parse(raw));
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('mt_token');
    if (!token) { setLoading(false); return; }
    fetch('/api/video/salas', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => { setSalas(Array.isArray(data) ? data : []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function criarSala() {
    const token = localStorage.getItem('mt_token');
    if (!token) return;
    setCriando(true); setErroSala('');
    try {
      const res = await fetch('/api/video/criar-sala', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nome: nomeSala, max_participantes: 12, link_meet: linkMeet.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        try { localStorage.setItem('mt_link_meet_mentoria', linkMeet.trim()); } catch {}
        setSalaAtiva(data); registrarPresenca(data);
        setSalas(s => [...s, { ...data, id: data.db_id, principal: false }]);
      } else {
        setErroSala(typeof data.detail === 'string' ? data.detail : 'Não foi possível criar a sala.');
      }
    } catch { setErroSala('Erro de conexão.'); } finally { setCriando(false); }
  }

  // Registra a presença no histórico (aluno e professor) — sem travar a entrada
  function registrarPresenca(sala: Sala) {
    const token = localStorage.getItem('mt_token');
    const room = sala.jitsi_room_id || sala.sala_id;
    if (!token || !room) return;
    fetch('/api/historico/presenca', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jitsi_room_id: room, nome: sala.nome }),
    }).catch(() => {});
  }

  const urlMeet = (s: Sala) => s.url_meet ?? (s.provedor === 'google_meet' ? s.url : null);
  const urlJitsi = (s: Sala) =>
    s.url_jitsi ?? (s.provedor !== 'google_meet' ? s.url : `https://meet.jit.si/${s.jitsi_room_id || s.sala_id}`);

  function entrarSala(sala: Sala, via?: 'meet' | 'jitsi') {
    setModo(via ?? (urlMeet(sala) ? 'meet' : 'jitsi'));
    setSalaAtiva(sala);
    registrarPresenca(sala);
  }

  // Admin: link do Google Meet da Sala Principal (vazio = só Jitsi)
  const [linkPrincipal, setLinkPrincipal] = useState('');
  const [msgPrincipal, setMsgPrincipal] = useState('');
  const principal = salas.find(s => s.principal);
  useEffect(() => { setLinkPrincipal(principal?.url_meet || ''); }, [principal?.url_meet]);
  async function salvarPrincipal(link: string) {
    const token = localStorage.getItem('mt_token');
    setMsgPrincipal('');
    try {
      const res = await fetch('/api/video/sala-principal/link', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ link_meet: link.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsgPrincipal(`❌ ${typeof data.detail === 'string' ? data.detail : 'Não foi possível salvar.'}`); return; }
      setSalas(ss => ss.map(x => (x.principal ? { ...x, ...data } : x)));
      setLinkPrincipal(data.url_meet || '');
      setMsgPrincipal(data.url_meet ? '✅ Sala Principal com Google Meet e Jitsi.' : '✅ Sala Principal só com Jitsi.');
    } catch { setMsgPrincipal('❌ Erro de conexão.'); }
  }

  const canCreate = user?.role === 'admin' || user?.role === 'professor' || user?.role === 'mentor';

  return (
    <div style={{ padding: '1.5rem 1rem', maxWidth: '900px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1a1a2e', margin: '0 0 .25rem' }}>
          🎥 MENTORIA_TEGO
        </h1>
        <p style={{ fontSize: '.85rem', color: '#666', margin: 0 }}>
          Sala de videoconferência para preparação FEBRASGO · até 12 participantes
        </p>
      </div>

      {/* Sala ativa — Jitsi embed */}
      {salaAtiva ? (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            marginBottom: '.75rem',
          }}>
            <div>
              <strong style={{ color: '#c73b82' }}>{salaAtiva.nome}</strong>
              <span style={{ fontSize: '.75rem', color: '#888', marginLeft: '.5rem' }}>
                · {salaAtiva.max_participantes} participantes máx.
              </span>
            </div>
            <button
              onClick={() => setSalaAtiva(null)}
              style={{
                background: '#fff0f3', border: '1px solid #f9a8d4', color: '#c73b82',
                borderRadius: '.5rem', padding: '.35rem .75rem', fontSize: '.8rem',
                cursor: 'pointer', fontWeight: 600,
              }}
            >
              ✕ Sair da sala
            </button>
          </div>
          {urlMeet(salaAtiva) && (
            <div style={{ display: 'flex', gap: '.5rem', marginBottom: '.75rem' }}>
              {(['meet', 'jitsi'] as const).map(m => (
                <button key={m} onClick={() => setModo(m)}
                  style={{
                    flex: 1, padding: '.5rem', borderRadius: '.6rem', fontWeight: 700, fontSize: '.85rem', cursor: 'pointer',
                    border: modo === m ? '2px solid #c73b82' : '1px solid #e0e0e8',
                    background: modo === m ? '#fff0f9' : '#fff', color: modo === m ? '#c73b82' : '#555',
                  }}>
                  {m === 'meet' ? 'Google Meet' : 'Jitsi'}
                </button>
              ))}
            </div>
          )}
          {modo === 'meet' && urlMeet(salaAtiva) ? (
            <div style={{ borderRadius: '1rem', padding: '2.5rem 1.5rem', textAlign: 'center', background: '#fff', boxShadow: '0 4px 20px rgba(0,0,0,.12)' }}>
              <div style={{ fontSize: '2.5rem' }}>🎥</div>
              <p style={{ fontWeight: 700, fontSize: '1.05rem', margin: '.5rem 0' }}>Entrar pelo Google Meet</p>
              <p style={{ color: '#666', fontSize: '.85rem', margin: '0 auto 1.25rem', maxWidth: 340 }}>
                O Google não deixa o Meet abrir dentro de outro site. O botão abre a reunião no app do Meet ou no navegador. Sua presença já foi registrada.
              </p>
              <a href={urlMeet(salaAtiva)!} target="_blank" rel="noreferrer" className="btn primary">Entrar no Google Meet ↗</a>
              <p style={{ fontSize: '.78rem', color: '#888', marginTop: '1rem' }}>
                Problema com o Meet? <button onClick={() => setModo('jitsi')} style={{ background: 'none', border: 0, color: '#c73b82', fontWeight: 700, cursor: 'pointer', padding: 0 }}>Usar o Jitsi</button>
              </p>
            </div>
          ) : (
            <div style={{ borderRadius: '1rem', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,.12)' }}>
              <iframe
                src={`${urlJitsi(salaAtiva)}#userInfo.displayName=${encodeURIComponent(user?.nome || 'Participante')}&config.startWithAudioMuted=true&config.startWithVideoMuted=false&interfaceConfig.SHOW_JITSI_WATERMARK=false&interfaceConfig.DEFAULT_REMOTE_DISPLAY_NAME=Participante`}
                allow="camera; microphone; fullscreen; display-capture; autoplay"
                style={{ width: '100%', height: '560px', border: 0 }}
                title="Sala de Mentoria TEGO"
              />
            </div>
          )}
          <div style={{
            background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '.5rem',
            padding: '.6rem 1rem', marginTop: '.75rem', fontSize: '.8rem', color: '#16a34a',
          }}>
            {(() => { const u = modo === 'meet' && urlMeet(salaAtiva) ? urlMeet(salaAtiva)! : urlJitsi(salaAtiva); return (<>
              <a href={u} target="_blank" rel="noreferrer" className="btn primary sm" style={{ marginRight: '.75rem' }}>Abrir em nova aba ↗</a>
              🔗 Link ({modo === 'meet' && urlMeet(salaAtiva) ? 'Google Meet' : 'Jitsi'}): <a href={u} target="_blank" rel="noreferrer" style={{ color: '#c73b82' }}>{u}</a>
              <span style={{ color: '#666', marginLeft: '.5rem' }}>— copie e compartilhe com os participantes</span>
            </>); })()}
          </div>
        </div>
      ) : (
        <>
          {/* Sala Principal */}
          <div style={{
            background: 'linear-gradient(135deg, #fff0f9 0%, #fdf2ff 100%)',
            border: '1.5px solid #f9a8d4', borderRadius: '1rem', padding: '1.5rem',
            marginBottom: '1.5rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.75rem' }}>
              <div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: '#c73b82', marginBottom: '.25rem' }}>
                  🏛️ Sala Principal — MENTORIA TEGO
                </div>
                <div style={{ fontSize: '.82rem', color: '#666' }}>
                  Sala permanente para mentoria em grupo · até 12 participantes
                </div>
              </div>
              <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                {principal?.url_meet && (
                  <button onClick={() => entrarSala(principal, 'meet')}
                    style={{ background: '#c73b82', color: '#fff', border: 'none', borderRadius: '.75rem', padding: '.6rem 1.1rem', fontWeight: 700, fontSize: '.88rem', cursor: 'pointer' }}>
                    ▶ Google Meet
                  </button>
                )}
                <button onClick={() => entrarSala(principal || {
                  sala_id: 'MentoriaTEGO-Principal-2026', jitsi_room_id: 'MentoriaTEGO-Principal-2026',
                  url: 'https://meet.jit.si/MentoriaTEGO-Principal-2026', nome: 'Sala Principal — MENTORIA TEGO',
                  max_participantes: 12, principal: true, provedor: 'jitsi',
                }, 'jitsi')}
                  style={{ background: principal?.url_meet ? '#fff' : '#c73b82', color: principal?.url_meet ? '#c73b82' : '#fff', border: '1.5px solid #c73b82', borderRadius: '.75rem', padding: '.6rem 1.1rem', fontWeight: 700, fontSize: '.88rem', cursor: 'pointer' }}>
                  ▶ {principal?.url_meet ? 'Jitsi' : 'Entrar agora'}
                </button>
              </div>
            </div>
            {user?.role === 'admin' && (
              <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px dashed #f9a8d4' }}>
                <div style={{ fontSize: '.8rem', fontWeight: 700, color: '#555', marginBottom: '.4rem' }}>
                  Google Meet da Sala Principal (só o admin vê)
                </div>
                <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                  <input value={linkPrincipal} onChange={e => setLinkPrincipal(e.target.value)} inputMode="url"
                    placeholder="https://meet.google.com/abc-defg-hij"
                    style={{ flex: 1, minWidth: 200, padding: '.5rem .8rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.85rem' }} />
                  <button onClick={() => salvarPrincipal(linkPrincipal)}
                    style={{ background: '#c73b82', color: '#fff', border: 0, borderRadius: '.6rem', padding: '.5rem .9rem', fontWeight: 700, fontSize: '.82rem', cursor: 'pointer' }}>
                    Salvar link
                  </button>
                  {principal?.url_meet && (
                    <button onClick={() => salvarPrincipal('')}
                      style={{ background: '#fff', color: '#c73b82', border: '1px solid #f9a8d4', borderRadius: '.6rem', padding: '.5rem .9rem', fontWeight: 700, fontSize: '.82rem', cursor: 'pointer' }}>
                      Usar só Jitsi
                    </button>
                  )}
                </div>
                {msgPrincipal && <div style={{ fontSize: '.8rem', marginTop: '.4rem' }}>{msgPrincipal}</div>}
              </div>
            )}
          </div>

          {/* Salas criadas */}
          {salas.filter(s => !s.principal).length > 0 && (
            <div style={{ marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#333', marginBottom: '.75rem' }}>
                Salas ativas
              </h2>
              <div style={{ display: 'grid', gap: '.75rem' }}>
                {salas.filter(s => !s.principal).map((sala, i) => (
                  <div key={i} style={{
                    background: '#fff', border: '1px solid #e8e8f0', borderRadius: '.75rem',
                    padding: '1rem 1.25rem', display: 'flex', alignItems: 'center',
                    justifyContent: 'space-between', gap: '.75rem',
                  }}>
                    <div>
                      <div style={{ fontWeight: 600, color: '#1a1a2e', marginBottom: '.2rem' }}>{sala.nome}</div>
                      <div style={{ fontSize: '.75rem', color: '#888' }}>
                        Criada por: {sala.criada_por_nome || 'você'} · {sala.max_participantes} pessoas · {sala.provedor === 'google_meet' ? 'Google Meet ou Jitsi' : 'Jitsi'}
                      </div>
                    </div>
                    <button
                      onClick={() => entrarSala(sala)}
                      style={{
                        background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#16a34a',
                        borderRadius: '.5rem', padding: '.4rem .9rem', fontWeight: 600,
                        fontSize: '.82rem', cursor: 'pointer',
                      }}
                    >
                      Entrar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Criar sala (professor/admin) */}
          {canCreate && (
            <div style={{
              background: '#fff', border: '1.5px dashed #d1d5db', borderRadius: '1rem',
              padding: '1.5rem',
            }}>
              <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#333', margin: '0 0 1rem' }}>
                ➕ Criar nova sala privada
              </h2>
              <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
                <input
                  value={nomeSala} onChange={e => setNomeSala(e.target.value)}
                  placeholder="Nome da sala..."
                  style={{
                    flex: 1, minWidth: '200px', padding: '.6rem 1rem', border: '1.5px solid #e0e0e8',
                    borderRadius: '.6rem', fontSize: '.9rem', outline: 'none',
                  }}
                />
                <button
                  onClick={criarSala} disabled={criando || !nomeSala.trim()}
                  style={{
                    background: criando ? '#d9a0bc' : '#c73b82', color: '#fff', border: 'none',
                    borderRadius: '.6rem', padding: '.6rem 1.25rem', fontWeight: 700,
                    fontSize: '.88rem', cursor: criando ? 'not-allowed' : 'pointer',
                  }}
                >
                  {criando ? '⏳ Criando...' : '🔗 Criar sala'}
                </button>
              </div>
              <input
                value={linkMeet} onChange={e => setLinkMeet(e.target.value)} inputMode="url"
                placeholder="Link do seu Google Meet (opcional) — https://meet.google.com/abc-defg-hij"
                style={{
                  width: '100%', marginTop: '.75rem', padding: '.6rem 1rem', border: '1.5px solid #e0e0e8',
                  borderRadius: '.6rem', fontSize: '.88rem', outline: 'none', boxSizing: 'border-box',
                }}
              />
              <p style={{ fontSize: '.75rem', color: '#888', margin: '.4rem 0 0' }}>
                Com o link, os alunos entram pela sua reunião do Google Meet. Sem link, a sala usa o Jitsi.
              </p>
              {erroSala && <p style={{ fontSize: '.8rem', color: '#b91c1c', margin: '.5rem 0 0' }}>{erroSala}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
