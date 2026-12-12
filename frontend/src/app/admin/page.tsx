'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Usuario {
  id: string;
  nome: string;
  email: string;
  role: string;
  ativo: boolean;
  bio?: string;
  created_at?: string;
  cadastro_status?: string;
  email_confirmado?: boolean;
}

const ROLE_LABEL: Record<string, string> = {
  admin: '👑 Admin', professor: '🎓 Professor', mentor: '🏅 Mentor', aluno: '📚 Aluno',
};
const ROLE_COLOR: Record<string, string> = {
  admin: '#7c3aed', professor: '#c73b82', mentor: '#0ea5e9', aluno: '#16a34a',
};

export default function AdminPage() {
  const router = useRouter();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [tab, setTab] = useState<'lista' | 'novo'>('lista');
  const [form, setForm] = useState({ nome: '', email: '', senha: '', role: 'aluno', bio: '' });
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState('');
  const [senhaModal, setSenhaModal] = useState<{ id: string; nome: string } | null>(null);
  const [novaSenha, setNovaSenha] = useState('');
  const [testandoEmail, setTestandoEmail] = useState(false);

  const token = typeof window !== 'undefined' ? localStorage.getItem('mt_token') : null;
  const userRaw = typeof window !== 'undefined' ? localStorage.getItem('mt_user') : null;
  const user = userRaw ? JSON.parse(userRaw) : null;

  const h = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);

  useEffect(() => {
    if (!token || user?.role !== 'admin') { router.push('/login'); return; }
    carregar();
  }, []);

  async function carregar() {
    setLoading(true); setErro('');
    try {
      const res = await fetch('/api/admin/usuarios', { headers: h() });
      const data = await res.json();
      if (res.ok) setUsuarios(data);
      else setErro(data.detail || 'Erro ao carregar');
    } catch { setErro('Erro de conexão'); }
    finally { setLoading(false); }
  }

  async function criarUsuario(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true); setMsg('');
    try {
      const res = await fetch('/api/admin/usuarios', {
        method: 'POST',
        headers: { ...h(), 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg('✅ Usuário criado com sucesso!');
        setForm({ nome: '', email: '', senha: '', role: 'aluno', bio: '' });
        await carregar(); setTab('lista');
      } else { setMsg(`❌ ${data.detail || 'Erro ao criar'}`); }
    } catch { setMsg('❌ Erro de conexão'); }
    finally { setSalvando(false); }
  }

  async function toggleAtivo(u: Usuario) {
    setMsg('');
    try {
      const res = await fetch(`/api/admin/usuarios/${u.id}`, {
        method: 'PATCH',
        headers: { ...h(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo: !u.ativo }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMsg(`❌ ${data.detail || 'Não foi possível alterar o usuário.'}`);
      }
    } catch { setMsg('❌ Erro de conexão'); }
    await carregar();
  }

  async function salvarSenha() {
    if (!senhaModal || !novaSenha) return;
    if (novaSenha.length < 6) { setMsg('❌ A senha deve ter pelo menos 6 caracteres.'); return; }
    try {
      const res = await fetch(`/api/admin/usuarios/${senhaModal.id}/senha`, {
        method: 'PATCH',
        headers: { ...h(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ nova_senha: novaSenha }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(`❌ ${data.detail || 'Não foi possível alterar a senha.'}`); return; }
      setSenhaModal(null); setNovaSenha(''); setMsg('✅ Senha alterada!');
    } catch { setMsg('❌ Erro de conexão'); }
  }

  async function decidir(u: Usuario, acao: 'aprovar' | 'rejeitar') {
    if (acao === 'rejeitar' && !confirm(`Rejeitar o cadastro de ${u.nome}?`)) return;
    setMsg('');
    const res = await fetch(`/api/admin/usuarios/${u.id}/${acao}`, { method: 'POST', headers: h() });
    const data = await res.json().catch(() => ({}));
    setMsg(res.ok ? `✅ ${data.message || 'Feito.'} ${acao === 'aprovar' ? 'Enviamos um e-mail avisando.' : ''}` : `❌ ${data.detail || 'Erro'}`);
    await carregar();
  }

  async function testarEmail() {
    setTestandoEmail(true); setMsg('');
    try {
      const res = await fetch('/api/admin/teste-email', { method: 'POST', headers: h() });
      const data = await res.json();
      setMsg(data.ok ? `✅ E-mail de teste enviado para ${data.para}. Confira a caixa de entrada (e o spam).`
                     : `❌ O envio falhou: ${data.detalhe || data.detail || 'erro desconhecido'}`);
    } catch { setMsg('❌ Erro de conexão'); }
    finally { setTestandoEmail(false); }
  }

  const pendentes = usuarios.filter(u => u.cadastro_status === 'pendente');
  const por_role = (r: string) => usuarios.filter(u => u.role === r);

  return (
    <div style={{ padding: '1.5rem 1rem', maxWidth: '900px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '.75rem' }}>
        <div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', margin: '0 0 .2rem' }}>
            ⚙️ Painel Admin — MENTORIA_TEGO
          </h1>
          <p style={{ fontSize: '.82rem', color: '#888', margin: 0 }}>
            Gestão de alunos, professores e mentores
          </p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem' }}>
          <button
            onClick={() => { setTab('lista'); setMsg(''); }}
            style={{
              padding: '.5rem 1rem', borderRadius: '.5rem', fontWeight: 600, fontSize: '.85rem', cursor: 'pointer',
              background: tab === 'lista' ? '#c73b82' : '#f3f4f6',
              color: tab === 'lista' ? '#fff' : '#444', border: 'none',
            }}
          >
            Lista
          </button>
          <button
            onClick={() => { setTab('novo'); setMsg(''); }}
            style={{
              padding: '.5rem 1rem', borderRadius: '.5rem', fontWeight: 600, fontSize: '.85rem', cursor: 'pointer',
              background: tab === 'novo' ? '#c73b82' : '#f3f4f6',
              color: tab === 'novo' ? '#fff' : '#444', border: 'none',
            }}
          >
            + Novo usuário
          </button>
        </div>
      </div>

      {msg && (
        <div style={{
          padding: '.6rem 1rem', borderRadius: '.5rem', marginBottom: '1rem', fontSize: '.85rem',
          background: msg.startsWith('✅') ? '#f0fdf4' : '#fff0f3',
          color: msg.startsWith('✅') ? '#16a34a' : '#c0392b',
          border: `1px solid ${msg.startsWith('✅') ? '#bbf7d0' : '#fca5a5'}`,
        }}>
          {msg}
        </div>
      )}

      {/* Novo usuário */}
      {tab === 'novo' && (
        <div style={{ background: '#fff', border: '1px solid #e8e8f0', borderRadius: '1rem', padding: '1.5rem' }}>
          <h2 style={{ margin: '0 0 1.25rem', fontSize: '1rem', fontWeight: 700 }}>Cadastrar novo usuário</h2>
          <form onSubmit={criarUsuario} style={{ display: 'grid', gap: '1rem' }}>
            {[
              { l: 'Nome completo', k: 'nome', t: 'text', p: 'Dr. Maria Silva' },
              { l: 'E-mail', k: 'email', t: 'email', p: 'maria@hospital.com' },
              { l: 'Senha inicial', k: 'senha', t: 'password', p: '••••••••' },
            ].map(({ l, k, t, p }) => (
              <div key={k}>
                <label style={{ fontSize: '.82rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.35rem' }}>{l}</label>
                <input
                  type={t} required minLength={k === 'senha' ? 6 : undefined} value={(form as any)[k]} placeholder={p}
                  onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))}
                  style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none' }}
                />
              </div>
            ))}
            <div>
              <label style={{ fontSize: '.82rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.35rem' }}>Perfil</label>
              <select
                value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', outline: 'none' }}
              >
                <option value="aluno">📚 Aluno (residente/pós-grad)</option>
                <option value="professor">🎓 Professor</option>
                <option value="mentor">🏅 Mentor</option>
                <option value="admin">👑 Admin</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '.82rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.35rem' }}>Bio / Especialidade (opcional)</label>
              <textarea
                value={form.bio} onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                placeholder="GO, MFM, Uroginecologia..."
                rows={2}
                style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none', resize: 'vertical' }}
              />
            </div>
            <button
              type="submit" disabled={salvando}
              style={{
                padding: '.75rem', background: salvando ? '#d9a0bc' : '#c73b82', color: '#fff',
                border: 'none', borderRadius: '.6rem', fontWeight: 700, fontSize: '.9rem',
                cursor: salvando ? 'not-allowed' : 'pointer',
              }}
            >
              {salvando ? '⏳ Salvando...' : '✅ Cadastrar usuário'}
            </button>
          </form>
        </div>
      )}

      {/* Lista */}
      {tab === 'lista' && (
        <>
          {erro && <div style={{ color: '#c0392b', marginBottom: '1rem' }}>{erro}</div>}
          {loading ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#888' }}>Carregando usuários...</div>
          ) : (
            <>
              {/* Stats */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '.75rem', marginBottom: '1.5rem' }}>
                {(['admin', 'professor', 'mentor', 'aluno'] as const).map(r => (
                  <div key={r} style={{
                    background: '#fff', border: `2px solid ${ROLE_COLOR[r]}22`,
                    borderRadius: '.75rem', padding: '1rem', textAlign: 'center',
                  }}>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: ROLE_COLOR[r] }}>
                      {por_role(r).length}
                    </div>
                    <div style={{ fontSize: '.72rem', color: '#888', marginTop: '.2rem' }}>{ROLE_LABEL[r]}</div>
                  </div>
                ))}
              </div>

              {/* Cadastros pendentes */}
              <div style={{ background: '#fff', border: '1px solid #f9d6ea', borderRadius: '.75rem', padding: '1rem 1.25rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem', flexWrap: 'wrap', marginBottom: pendentes.length ? '.75rem' : 0 }}>
                  <strong style={{ color: '#8b1a5a' }}>🕓 Cadastros pendentes ({pendentes.length})</strong>
                  <button onClick={testarEmail} disabled={testandoEmail}
                    style={{ background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: '.4rem', padding: '.3rem .7rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}>
                    {testandoEmail ? 'Enviando…' : '✉️ Testar envio de e-mail'}
                  </button>
                </div>
                {pendentes.length === 0 && <div style={{ fontSize: '.82rem', color: '#888', marginTop: '.4rem' }}>Nenhum cadastro aguardando aprovação.</div>}
                {pendentes.map(u => (
                  <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap', borderTop: '1px solid #f3f4f6', padding: '.6rem 0' }}>
                    <div style={{ flex: 1, minWidth: '180px' }}>
                      <div style={{ fontWeight: 700, fontSize: '.88rem' }}>{u.nome} <span style={{ fontWeight: 500, color: ROLE_COLOR[u.role] }}>· {ROLE_LABEL[u.role]}</span></div>
                      <div style={{ fontSize: '.75rem', color: '#888' }}>
                        {u.email} · {u.email_confirmado ? <span style={{ color: '#16a34a' }}>e-mail confirmado ✓</span> : <span style={{ color: '#b26b00' }}>e-mail ainda não confirmado</span>}
                        {u.created_at ? ` · ${new Date(u.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}
                      </div>
                    </div>
                    <button onClick={() => decidir(u, 'aprovar')}
                      style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: '.4rem', padding: '.4rem .8rem', fontSize: '.78rem', cursor: 'pointer', fontWeight: 700 }}>
                      ✓ Aprovar
                    </button>
                    <button onClick={() => decidir(u, 'rejeitar')}
                      style={{ background: '#fff0f3', color: '#c0392b', border: '1px solid #fca5a5', borderRadius: '.4rem', padding: '.4rem .8rem', fontSize: '.78rem', cursor: 'pointer', fontWeight: 700 }}>
                      ✕ Rejeitar
                    </button>
                  </div>
                ))}
              </div>

              {/* Tabela */}
              {usuarios.map(u => (
                <div key={u.id} style={{
                  background: '#fff', border: '1px solid #e8e8f0', borderRadius: '.75rem',
                  padding: '1rem 1.25rem', marginBottom: '.6rem',
                  display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap',
                  opacity: u.ativo ? 1 : .55,
                }}>
                  <div style={{ flex: 1, minWidth: '180px' }}>
                    <div style={{ fontWeight: 700, color: '#1a1a2e', fontSize: '.9rem' }}>{u.nome}</div>
                    <div style={{ fontSize: '.75rem', color: '#888' }}>{u.email}</div>
                    {u.bio && <div style={{ fontSize: '.72rem', color: '#aaa', marginTop: '.15rem' }}>{u.bio}</div>}
                  </div>
                  <span style={{
                    background: `${ROLE_COLOR[u.role]}15`, color: ROLE_COLOR[u.role],
                    border: `1px solid ${ROLE_COLOR[u.role]}40`,
                    borderRadius: '999px', padding: '.2rem .75rem', fontSize: '.75rem', fontWeight: 600,
                  }}>
                    {ROLE_LABEL[u.role]}
                  </span>
                  <div style={{ display: 'flex', gap: '.5rem' }}>
                    <button
                      onClick={() => { setSenhaModal({ id: u.id, nome: u.nome }); setNovaSenha(''); }}
                      style={{ background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      🔑 Senha
                    </button>
                    <button
                      onClick={() => toggleAtivo(u)}
                      style={{
                        background: u.ativo ? '#fff0f3' : '#f0fdf4',
                        border: `1px solid ${u.ativo ? '#fca5a5' : '#bbf7d0'}`,
                        color: u.ativo ? '#c0392b' : '#16a34a',
                        borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600,
                      }}
                    >
                      {u.ativo ? '⊘ Desativar' : '✓ Ativar'}
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}

      {/* Modal senha */}
      {senhaModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem',
        }}>
          <div style={{ background: '#fff', borderRadius: '1rem', padding: '2rem', width: '100%', maxWidth: '380px' }}>
            <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem' }}>Alterar senha de {senhaModal.nome}</h3>
            <p style={{ fontSize: '.8rem', color: '#888', margin: '0 0 1rem' }}>
              O usuário deve alterar na próxima sessão.
            </p>
            <input
              type="password" value={novaSenha} onChange={e => setNovaSenha(e.target.value)}
              placeholder="Nova senha..."
              style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none', marginBottom: '1rem' }}
            />
            <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
              <button onClick={() => setSenhaModal(null)} style={{ padding: '.5rem 1rem', borderRadius: '.5rem', border: '1px solid #e0e0e8', background: '#f9f9f9', cursor: 'pointer', fontWeight: 600 }}>
                Cancelar
              </button>
              <button
                onClick={salvarSenha} disabled={!novaSenha}
                style={{ padding: '.5rem 1rem', borderRadius: '.5rem', background: '#c73b82', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 700 }}
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
