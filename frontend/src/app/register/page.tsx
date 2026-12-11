'use client';
export const dynamic = 'force-dynamic';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RegisterPage() {
  const router = useRouter();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [role, setRole] = useState('aluno');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(''); setSucesso('');
    if (senha.length < 6) { setErro('A senha deve ter pelo menos 6 caracteres.'); return; }
    if (senha !== confirmar) { setErro('As senhas não coincidem.'); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, email, senha, role }),
      });
      const data = await res.json();
      if (!res.ok) { setErro(data.detail || 'Erro ao cadastrar.'); return; }
      setSucesso(data.message || 'Cadastro enviado! Aguarde a aprovação do administrador.');
    } catch { setErro('Erro de conexão. Tente novamente.'); }
    finally { setLoading(false); }
  }

  if (sucesso) {
    return (
      <div style={outer}>
        <div style={card}>
          <div style={{ textAlign: 'center', fontSize: '3.5rem', marginBottom: '.75rem' }}>✅</div>
          <h2 style={{ textAlign: 'center', color: '#1a1a2e', margin: '0 0 .75rem', fontSize: '1.1rem' }}>
            Cadastro recebido!
          </h2>
          <p style={{ textAlign: 'center', color: '#666', fontSize: '.9rem', lineHeight: 1.6, margin: '0 0 1.5rem' }}>
            {sucesso}
          </p>
          <p style={{ textAlign: 'center', fontSize: '.82rem', color: '#999', margin: '0 0 1.5rem' }}>
            O administrador irá analisar sua solicitação e você receberá um e-mail de confirmação.
          </p>
          <button onClick={() => router.push('/login')} style={{ ...btn, background: '#c73b82', color: '#fff' }}>
            → Voltar ao login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={outer}>
      <div style={{ ...card, maxWidth: '440px' }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '.5rem', background: '#c73b82', color: '#fff', borderRadius: '.75rem', padding: '.5rem 1rem', marginBottom: '.75rem' }}>
            <span style={{ fontWeight: 800, fontSize: '1rem' }}>GO</span>
          </div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', margin: '0 0 .2rem' }}>MENTORIA_TEGO</h1>
          <p style={{ fontSize: '.8rem', color: '#888', margin: 0 }}>Preparação FEBRASGO · Ginecologia &amp; Obstetrícia</p>
        </div>

        <h2 style={{ textAlign: 'center', fontSize: '1rem', color: '#444', margin: '0 0 1.25rem', fontWeight: 600 }}>
          Solicitar Cadastro
        </h2>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '.9rem' }}>
            <label style={lbl}>Nome completo</label>
            <input type="text" required value={nome} onChange={e => setNome(e.target.value)}
              placeholder="Dra. Maria Silva" autoComplete="name" style={inp}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#d5dce5')} />
          </div>

          <div style={{ marginBottom: '.9rem' }}>
            <label style={lbl}>E-mail</label>
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)}
              placeholder="seu@email.com" autoComplete="email" style={inp}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#d5dce5')} />
          </div>

          <div style={{ marginBottom: '.9rem' }}>
            <label style={lbl}>Perfil</label>
            <select value={role} onChange={e => setRole(e.target.value)} style={{ ...inp, cursor: 'pointer' }}>
              <option value="aluno">Aluno / Residente</option>
              <option value="professor">Professor</option>
              <option value="mentor">Mentor</option>
            </select>
          </div>

          <div style={{ marginBottom: '.9rem' }}>
            <label style={lbl}>Senha</label>
            <input type="password" required value={senha} onChange={e => setSenha(e.target.value)}
              placeholder="Mínimo 6 caracteres" autoComplete="new-password" style={inp}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#d5dce5')} />
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label style={lbl}>Confirmar senha</label>
            <input type="password" required value={confirmar} onChange={e => setConfirmar(e.target.value)}
              placeholder="Repita a senha" autoComplete="new-password" style={inp}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#d5dce5')} />
          </div>

          {erro && (
            <div style={erroBox}>⚠️ {erro}</div>
          )}

          <button type="submit" disabled={loading}
            style={{ ...btn, background: loading ? '#d9a0bc' : '#c73b82', color: '#fff', marginBottom: '.75rem' }}>
            {loading ? '⏳ Enviando...' : '→ Solicitar cadastro'}
          </button>

          <button type="button" onClick={() => router.push('/login')}
            style={{ ...btn, background: '#f4f6f9', color: '#555' }}>
            ← Já tenho cadastro
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '1rem', fontSize: '.73rem', color: '#ccc', lineHeight: 1.5 }}>
          Acesso exclusivo para membros da MENTORIA_TEGO.
          <br />Sua solicitação será analisada pelo administrador.
        </p>
      </div>
    </div>
  );
}

const outer: React.CSSProperties = {
  minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: 'linear-gradient(135deg,#c73b82 0%,#8b1a5a 100%)', padding: '1rem',
};
const card: React.CSSProperties = {
  background: '#fff', borderRadius: '1.25rem', padding: '2.25rem 2rem',
  width: '100%', maxWidth: '400px', boxShadow: '0 20px 60px rgba(0,0,0,.18)',
};
const lbl: React.CSSProperties = { fontSize: '.8rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.35rem' };
const inp: React.CSSProperties = {
  width: '100%', padding: '.72rem 1rem', border: '1.5px solid #d5dce5',
  borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none', background: '#fff',
};
const btn: React.CSSProperties = {
  width: '100%', padding: '.82rem', border: 'none', borderRadius: '.6rem',
  fontSize: '.95rem', fontWeight: 700, cursor: 'pointer', display: 'block', textAlign: 'center',
  touchAction: 'manipulation',
};
const erroBox: React.CSSProperties = {
  background: '#fff0f3', border: '1px solid #fca5a5', borderRadius: '.5rem',
  padding: '.6rem .9rem', marginBottom: '1rem', fontSize: '.82rem', color: '#c0392b',
};
