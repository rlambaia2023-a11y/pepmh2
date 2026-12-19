'use client';
import { dataBR, dataHoraBR } from '@/lib/datas';
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import BackupPainel from '@/components/BackupPainel';
import BotaoBackupCompleto from '@/components/BotaoBackupCompleto';
import { ConfirmarModal, type Confirmacao } from '@/components/ConfirmarModal';
import { Campo } from '@/components/Campo';
import { Esqueleto } from '@/components/Esqueleto';
import { limparDados } from '@/lib/dados';
import { Paginacao } from '@/components/Paginacao';
import { guardarToken } from '@/lib/sessao';
import { buscarPessoas, paginar, statusConta } from '@/lib/listas';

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
  master?: boolean;
}

interface SimuladoAdm {
  id: string; modo: string; status: string; total_questoes: number | null; total_acertos: number | null;
  nota: number | null; ginecologia: number | null; obstetricia: number | null; aprovado: boolean | null; data: string;
}
interface HistoricoAdm {
  usuario: { id: string; nome: string; email: string; role: string };
  totais: { questoes: number; acertos: number; simulados: number; atividades: number };
  simulados: SimuladoAdm[];
}
const STATUS_SIM: Record<string, string> = {
  concluido: 'Concluído', cancelado: 'Cancelado', erro: 'Erro', preparando: 'Preparando', pronto: 'Pronto',
  bloco1: 'Em andamento', intervalo: 'Intervalo', bloco2: 'Em andamento',
};

const ROLE_LABEL: Record<string, string> = {
  admin: '👑 Admin', professor: '🩺 Profissional', mentor: '🏅 Mentor', aluno: '📚 Aluno',
};
const ROLE_COLOR: Record<string, string> = {
  admin: '#7c3aed', professor: '#c73b82', mentor: '#0ea5e9', aluno: '#16a34a',
};

const filtro: React.CSSProperties = { padding: '.55rem .8rem', border: '1px solid #d5d9e0', borderRadius: '.5rem', fontSize: '.88rem', background: '#fff' };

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
  const [emailModal, setEmailModal] = useState<Usuario | null>(null);
  const [novoEmail, setNovoEmail] = useState('');
  const [excluirModal, setExcluirModal] = useState<Usuario | null>(null);
  const [confirmaEmail, setConfirmaEmail] = useState('');
  const [modalErro, setModalErro] = useState('');
  const [processando, setProcessando] = useState(false);
  const [testandoEmail, setTestandoEmail] = useState(false);
  const [histModal, setHistModal] = useState<HistoricoAdm | null>(null);
  const [histCarregando, setHistCarregando] = useState(false);
  const [histMsg, setHistMsg] = useState('');
  const [busca, setBusca] = useState('');
  const [filtroPerfil, setFiltroPerfil] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [pagina, setPagina] = useState(1);
  const [confirma, setConfirma] = useState<Confirmacao | null>(null);

  useEffect(() => { setPagina(1); }, [busca, filtroPerfil, filtroStatus]);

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
    limparDados();      // mudou usuário: as outras telas (alunos, turmas) buscam de novo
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

  // Devolve o erro, ou nada se deu certo
  async function mudarAtivo(u: Usuario, ativo: boolean): Promise<string | void> {
    setMsg('');
    const res = await fetch(`/api/admin/usuarios/${u.id}`, {
      method: 'PATCH',
      headers: { ...h(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ativo }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return data.detail || 'Não foi possível alterar o usuário.';
    setMsg(`✅ ${u.nome}: acesso ${ativo ? 'ativado' : 'desativado'}.`);
    await carregar();
  }

  async function toggleAtivo(u: Usuario) {
    if (!u.ativo) {
      const falha = await mudarAtivo(u, true).catch(() => 'Erro de conexão');
      if (falha) setMsg(`❌ ${falha}`);
      return;
    }
    setConfirma({
      titulo: 'Desativar este usuário?', nome: u.nome, detalhe: `${u.email} · ${ROLE_LABEL[u.role]}`, acao: 'Desativar',
      texto: 'A pessoa perde o acesso na hora. Os dados dela continuam guardados e você pode ativar de novo quando quiser.',
      onConfirmar: () => mudarAtivo(u, false),
    });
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
      if (data.access_token) guardarToken(data.access_token);   // trocou a própria senha
      setSenhaModal(null); setNovaSenha(''); setMsg('✅ Senha alterada! As sessões abertas dessa conta foram encerradas.');
    } catch { setMsg('❌ Erro de conexão'); }
  }

  function abrirEmail(u: Usuario) { setEmailModal(u); setNovoEmail(u.email); setModalErro(''); }
  function abrirExcluir(u: Usuario) { setExcluirModal(u); setConfirmaEmail(''); setModalErro(''); }

  async function salvarEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!emailModal) return;
    setProcessando(true); setModalErro('');
    try {
      const res = await fetch(`/api/admin/usuarios/${emailModal.id}/email`, {
        method: 'PATCH',
        headers: { ...h(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: novoEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setModalErro(typeof data.detail === 'string' ? data.detail : 'Não foi possível alterar o e-mail.'); return; }
      setEmailModal(null); setMsg(`✅ ${data.mensagem || 'E-mail alterado.'}`);
      await carregar();
    } catch { setModalErro('Erro de conexão'); }
    finally { setProcessando(false); }
  }

  async function excluirUsuario(e: React.FormEvent) {
    e.preventDefault();
    if (!excluirModal || confirmaEmail.trim().toLowerCase() !== excluirModal.email) return;
    setProcessando(true); setModalErro('');
    try {
      const res = await fetch(`/api/admin/usuarios/${excluirModal.id}`, { method: 'DELETE', headers: h() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setModalErro(typeof data.detail === 'string' ? data.detail : 'Não foi possível excluir.'); return; }
      setExcluirModal(null); setMsg(`✅ ${data.mensagem || 'Usuário excluído.'}`);
      await carregar();
    } catch { setModalErro('Erro de conexão'); }
    finally { setProcessando(false); }
  }

  function rejeitar(u: Usuario) {
    setConfirma({
      titulo: 'Rejeitar este cadastro?', nome: u.nome, detalhe: `${u.email} · ${ROLE_LABEL[u.role]}`, acao: 'Rejeitar',
      texto: 'A pessoa não poderá entrar e receberá um e-mail avisando.',
      onConfirmar: () => decidir(u, 'rejeitar'),
    });
  }

  async function decidir(u: Usuario, acao: 'aprovar' | 'rejeitar'): Promise<string | void> {
    setMsg('');
    const res = await fetch(`/api/admin/usuarios/${u.id}/${acao}`, { method: 'POST', headers: h() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && acao === 'rejeitar') return data.detail || 'Não foi possível rejeitar.';
    setMsg(res.ok ? `✅ ${data.message || 'Feito.'} ${acao === 'aprovar' ? 'Enviamos um e-mail avisando.' : ''}` : `❌ ${data.detail || 'Erro'}`);
    await carregar();
  }

  async function abrirHistorico(id: string) {
    setHistCarregando(true); setHistMsg('');
    try {
      const res = await fetch(`/api/admin/usuarios/${id}/historico`, { headers: h(), cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setHistModal(data);
      else setMsg(`❌ ${data.detail || 'Não foi possível abrir o histórico.'}`);
    } catch { setMsg('❌ Erro de conexão'); }
    finally { setHistCarregando(false); }
  }

  function apagarSimulado(s: SimuladoAdm) {
    if (!histModal) return;
    const u = histModal.usuario;
    setConfirma({
      titulo: 'Apagar este simulado?', nome: u.nome, detalhe: `Simulado de ${s.total_questoes ?? '?'} questões, ${dataBR(s.data)}`, acao: 'Apagar de vez',
      texto: 'O simulado sai do histórico da pessoa. Não dá para desfazer.',
      onConfirmar: async () => {
        setHistMsg('');
        const res = await fetch(`/api/historico/simulados/${s.id}`, { method: 'DELETE', headers: h() });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return data.detail || 'Não foi possível apagar.';
        await abrirHistorico(u.id);
        setHistMsg('✅ Simulado apagado.');
      },
    });
  }

  function apagarHistorico() {
    if (!histModal) return;
    const u = histModal.usuario;
    setConfirma({
      titulo: 'Apagar TODO o histórico de estudo?', nome: u.nome, detalhe: u.email, acao: 'Apagar tudo',
      texto: 'Saem as questões respondidas, os simulados e a linha do tempo. A conta, turmas, flashcards, cronograma e aulas continuam. Não dá para desfazer.',
      onConfirmar: async () => {
        setHistMsg('');
        const res = await fetch(`/api/admin/usuarios/${u.id}/historico`, { method: 'DELETE', headers: h() });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return data.detail || 'Não foi possível apagar.';
        await abrirHistorico(u.id);
        setHistMsg(`✅ Histórico zerado: ${data.questoes} respostas, ${data.simulados} simulados e ${data.atividades} registros da linha do tempo apagados.`);
      },
    });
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
  const filtrados = buscarPessoas(usuarios, busca)
    .filter(u => (!filtroPerfil || u.role === filtroPerfil) && (!filtroStatus || statusConta(u) === filtroStatus));
  const pag = paginar(filtrados, pagina);
  const por_role = (r: string) => usuarios.filter(u => u.role === r);

  return (
    <div style={{ padding: '1.5rem 1rem', maxWidth: '900px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '.75rem' }}>
        <div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', margin: '0 0 .2rem' }}>
            ⚙️ Painel Admin — TEGO AprovaIA
          </h1>
          <p style={{ fontSize: '.82rem', color: '#888', margin: 0 }}>
            Gestão de alunos, profissionais e mentores
          </p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <BotaoBackupCompleto onMsg={setMsg} />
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

      {tab === 'lista' && <BackupPainel />}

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
                <option value="professor">🩺 Profissional (acesso clínico)</option>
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
            <Esqueleto cartoes={4} linhas={6} />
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
                        {u.created_at ? ` · ${dataHoraBR(u.created_at)}` : ''}
                      </div>
                    </div>
                    <button onClick={() => decidir(u, 'aprovar')}
                      style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: '.4rem', padding: '.4rem .8rem', fontSize: '.78rem', cursor: 'pointer', fontWeight: 700 }}>
                      ✓ Aprovar
                    </button>
                    <button onClick={() => rejeitar(u)}
                      style={{ background: '#fff0f3', color: '#c0392b', border: '1px solid #fca5a5', borderRadius: '.4rem', padding: '.4rem .8rem', fontSize: '.78rem', cursor: 'pointer', fontWeight: 700 }}>
                      ✕ Rejeitar
                    </button>
                    <button
                      onClick={() => abrirEmail(u)}
                      style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      ✉️ E-mail
                    </button>
                    <button
                      onClick={() => abrirExcluir(u)}
                      style={{ background: '#c0392b', border: '1px solid #c0392b', color: '#fff', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      🗑️ Excluir
                    </button>
                  </div>
                ))}
              </div>

              {/* Busca e filtros */}
              <div className="row" style={{ marginBottom: '.75rem', alignItems: 'flex-end' }}>
                <Campo rotulo="Buscar usuário" style={{ flex: '1 1 200px' }}><input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Nome ou e-mail"
                  style={{ ...filtro, width: '100%' }} /></Campo>
                <Campo rotulo="Perfil"><select value={filtroPerfil} onChange={e => setFiltroPerfil(e.target.value)} style={filtro}>
                  <option value="">Todos os perfis</option>
                  <option value="admin">Admin</option>
                  <option value="professor">Profissional</option>
                  <option value="mentor">Mentor</option>
                  <option value="aluno">Aluno</option>
                </select></Campo>
                <Campo rotulo="Status"><select value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)} style={filtro}>
                  <option value="">Todos os status</option>
                  <option value="ativo">Ativos</option>
                  <option value="pendente">Pendentes</option>
                  <option value="inativo">Desativados</option>
                </select></Campo>
              </div>
              {filtrados.length === 0 && <div style={{ padding: '1.5rem', textAlign: 'center', color: '#666' }}>Nenhum usuário encontrado com esses filtros.</div>}

              {/* Tabela */}
              {pag.itens.map(u => (
                <div key={u.id} style={{
                  background: '#fff', border: '1px solid #e8e8f0', borderRadius: '.75rem',
                  padding: '1rem 1.25rem', marginBottom: '.6rem',
                  display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap',
                  opacity: u.ativo ? 1 : .55,
                }}>
                  <div style={{ flex: 1, minWidth: '180px' }}>
                    <div style={{ fontWeight: 700, color: '#1a1a2e', fontSize: '.9rem' }}>{u.nome}{u.master && <span title="Conta protegida: não pode ser excluída" style={{ fontSize: '.7rem', color: '#7c3aed', fontWeight: 600 }}> · 🔒 Master</span>}{u.id === user?.id && <span style={{ fontSize: '.7rem', color: '#555', fontWeight: 600 }}> · você</span>}</div>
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
                  <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                    <button
                      onClick={() => abrirHistorico(u.id)} disabled={histCarregando}
                      style={{ background: '#faf5ff', border: '1px solid #e9d5ff', color: '#7c3aed', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      📊 Histórico
                    </button>
                    {!u.master && (
                    <button
                      onClick={() => abrirEmail(u)}
                      style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      ✉️ E-mail
                    </button>
                    )}
                    {(!u.master || u.id === user?.id) && (
                    <button
                      onClick={() => { setSenhaModal({ id: u.id, nome: u.nome }); setNovaSenha(''); }}
                      style={{ background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      🔑 Senha
                    </button>
                    )}
                    {!u.master && u.id !== user?.id && (<>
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
                    <button
                      onClick={() => abrirExcluir(u)}
                      style={{ background: '#c0392b', border: '1px solid #c0392b', color: '#fff', borderRadius: '.4rem', padding: '.3rem .65rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      🗑️ Excluir
                    </button>
                    </>)}
                  </div>
                </div>
              ))}
              <Paginacao {...pag} onPagina={setPagina} />
            </>
          )}
        </>
      )}

      <ConfirmarModal pedido={confirma} onFechar={() => setConfirma(null)} />

      {/* Modal histórico e simulados */}
      {histModal && (
        <div role="dialog" aria-modal="true" style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem',
        }}>
          <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '640px', maxHeight: '88vh', overflowY: 'auto', position: 'relative' }}>
            <button onClick={() => setHistModal(null)} aria-label="Fechar"
              style={{ position: 'absolute', top: '.75rem', right: '.75rem', background: '#f3f4f6', border: 'none', borderRadius: '999px', width: 32, height: 32, cursor: 'pointer', fontSize: '1rem' }}>
              ✕
            </button>
            <h3 style={{ margin: '0 0 .2rem', fontSize: '1rem', paddingRight: '2.5rem' }}>📊 Histórico de {histModal.usuario.nome}</h3>
            <p style={{ fontSize: '.78rem', color: '#888', margin: '0 0 1rem' }}>{histModal.usuario.email} · {ROLE_LABEL[histModal.usuario.role] ?? histModal.usuario.role}</p>

            {histMsg && (
              <div style={{ padding: '.5rem .8rem', borderRadius: '.5rem', marginBottom: '.8rem', fontSize: '.8rem',
                background: histMsg.startsWith('✅') ? '#f0fdf4' : '#fff0f3', color: histMsg.startsWith('✅') ? '#16a34a' : '#c0392b' }}>
                {histMsg}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '.5rem', marginBottom: '1rem' }}>
              {[
                { l: 'Questões respondidas', v: histModal.totais.questoes },
                { l: 'Acertos', v: histModal.totais.acertos },
                { l: 'Simulados', v: histModal.totais.simulados },
                { l: 'Registros na linha do tempo', v: histModal.totais.atividades },
              ].map(k => (
                <div key={k.l} style={{ background: '#f9fafb', borderRadius: '.6rem', padding: '.6rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#1a1a2e' }}>{k.v}</div>
                  <div style={{ fontSize: '.68rem', color: '#888' }}>{k.l}</div>
                </div>
              ))}
            </div>

            <h4 style={{ margin: '0 0 .5rem', fontSize: '.88rem' }}>Simulados</h4>
            {histModal.simulados.length === 0 ? (
              <p style={{ fontSize: '.8rem', color: '#888', margin: '0 0 1rem' }}>Nenhum simulado.</p>
            ) : (
              <div style={{ marginBottom: '1rem' }}>
                {histModal.simulados.map(s => (
                  <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', borderTop: '1px solid #f3f4f6', padding: '.5rem 0', fontSize: '.8rem', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <strong>{dataBR(s.data)}</strong>
                      {' · '}{s.total_questoes ?? '?'} questões{s.modo === 'tego_completo' ? '' : ' (avulso)'}
                      {' · '}<span style={{ color: '#888' }}>{STATUS_SIM[s.status] ?? s.status}</span>
                      {s.nota !== null && s.status === 'concluido' && (
                        <span style={{ color: s.nota >= 60 ? '#16a34a' : '#c0392b', fontWeight: 700 }}> · {s.nota}%</span>
                      )}
                    </div>
                    <button onClick={() => apagarSimulado(s)} aria-label="Apagar simulado"
                      style={{ background: '#fff0f3', color: '#c0392b', border: '1px solid #fca5a5', borderRadius: '.4rem', padding: '.25rem .6rem', fontSize: '.75rem', cursor: 'pointer', fontWeight: 700 }}>
                      🗑️ Apagar
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ borderTop: '1px solid #fde2e2', paddingTop: '1rem', display: 'flex', gap: '.5rem', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '.72rem', color: '#888', flex: 1, minWidth: 200 }}>
                Zerar apaga questões, simulados e linha do tempo. Conta, turmas, flashcards, cronograma e aulas continuam.
              </span>
              <button onClick={apagarHistorico}
                disabled={!histModal.totais.questoes && !histModal.totais.simulados && !histModal.totais.atividades}
                style={{ background: '#c0392b', color: '#fff', border: 'none', borderRadius: '.5rem', padding: '.55rem 1rem', fontSize: '.8rem', cursor: 'pointer', fontWeight: 700,
                         opacity: (!histModal.totais.questoes && !histModal.totais.simulados && !histModal.totais.atividades) ? .5 : 1 }}>
                🗑️ Zerar todo o histórico
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal e-mail */}
      {emailModal && (
        <div role="dialog" aria-modal="true" aria-label="Alterar e-mail" style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem',
        }}>
          <form onSubmit={salvarEmail} style={{ background: '#fff', borderRadius: '1rem', padding: '2rem', width: '100%', maxWidth: '420px' }}>
            <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem' }}>Alterar e-mail de {emailModal.nome}</h3>
            <p style={{ fontSize: '.8rem', color: '#888', margin: '0 0 1rem' }}>
              É o e-mail usado para entrar no sistema. A senha não muda.
            </p>
            <Campo rotulo="Novo e-mail"><input
              type="email" required autoFocus value={novoEmail} onChange={e => setNovoEmail(e.target.value)}
              style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none', marginBottom: '1rem' }}
            /></Campo>
            {modalErro && <div role="alert" style={{ fontSize: '.8rem', color: '#c0392b', marginBottom: '1rem' }}>{modalErro}</div>}
            <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setEmailModal(null)} style={{ padding: '.5rem 1rem', borderRadius: '.5rem', border: '1px solid #e0e0e8', background: '#f9f9f9', cursor: 'pointer', fontWeight: 600 }}>
                Cancelar
              </button>
              <button type="submit" disabled={processando}
                style={{ padding: '.5rem 1rem', borderRadius: '.5rem', background: '#c73b82', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 700 }}>
                {processando ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal excluir */}
      {excluirModal && (
        <div role="dialog" aria-modal="true" aria-label="Excluir usuário" style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem',
        }}>
          <form onSubmit={excluirUsuario} style={{ background: '#fff', borderRadius: '1rem', padding: '2rem', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem', color: '#c0392b' }}>Excluir {excluirModal.nome}?</h3>
            <p style={{ fontSize: '.82rem', color: '#555', margin: '0 0 .75rem', lineHeight: 1.5 }}>
              A conta e tudo o que é dela serão apagados: histórico, simulados, cronograma, aulas, agenda, prontuários,
              pré-natal e teleconsultas. <strong>Não dá para desfazer.</strong> Para só bloquear o acesso, use Desativar.
            </p>
            <label style={{ fontSize: '.8rem', color: '#444', display: 'block', marginBottom: '.75rem' }}>
              Para confirmar, digite <strong>{excluirModal.email}</strong>
              <input
                type="text" autoFocus autoComplete="off" autoCapitalize="none" value={confirmaEmail} onChange={e => setConfirmaEmail(e.target.value)}
                style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none', marginTop: '.4rem' }}
              />
            </label>
            {modalErro && <div role="alert" style={{ fontSize: '.8rem', color: '#c0392b', marginBottom: '1rem' }}>{modalErro}</div>}
            <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setExcluirModal(null)} style={{ padding: '.5rem 1rem', borderRadius: '.5rem', border: '1px solid #e0e0e8', background: '#f9f9f9', cursor: 'pointer', fontWeight: 600 }}>
                Cancelar
              </button>
              <button type="submit" disabled={processando || confirmaEmail.trim().toLowerCase() !== excluirModal.email}
                style={{ padding: '.5rem 1rem', borderRadius: '.5rem', background: '#c0392b', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 700,
                         opacity: confirmaEmail.trim().toLowerCase() !== excluirModal.email ? .5 : 1 }}>
                {processando ? 'Excluindo…' : 'Excluir de vez'}
              </button>
            </div>
          </form>
        </div>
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
              As sessões abertas dessa conta serão encerradas. Peça para a pessoa trocar a senha em Meus dados.
            </p>
            <Campo rotulo="Nova senha"><input
              type="password" value={novaSenha} onChange={e => setNovaSenha(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              style={{ width: '100%', padding: '.65rem .9rem', border: '1.5px solid #e0e0e8', borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none', marginBottom: '1rem' }}
            /></Campo>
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
