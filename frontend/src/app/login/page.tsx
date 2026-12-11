'use client';
import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function setAuthCookie() {
  // Cookie lido pelo middleware (server-side) — sinaliza sessão ativa
  document.cookie = 'mt_auth=1; path=/; max-age=86400; SameSite=Strict';
}

function clearAuthCookie() {
  document.cookie = 'mt_auth=; path=/; max-age=0; SameSite=Strict';
}

export default function LoginPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');

  // Se já tem cookie válido com token no localStorage, redireciona direto
  useEffect(() => {
    const token = localStorage.getItem('mt_token');
    if (token) {
      setAuthCookie();           // garante que o cookie existe
      router.replace(params.get('next') || '/');
    } else {
      clearAuthCookie();         // limpa cookie órfão se token não existe
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErro('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, senha }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErro(data.detail || 'Email ou senha incorretos');
        return;
      }

      // 1. Persiste no localStorage (usado pelas chamadas de API)
      localStorage.setItem('mt_token', data.access_token);
      localStorage.setItem('mt_user', JSON.stringify({
        id: data.id, nome: data.nome, email: data.email, role: data.role,
      }));

      // 2. Grava cookie que o middleware verifica no servidor
      setAuthCookie();

      // 3. Redireciona para a rota original ou home
      router.replace(params.get('next') || '/');
    } catch {
      setErro('Erro de conexão. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(135deg, #c73b82 0%, #8b1a5a 100%)',
      padding: '1rem',
    }}>
      <div style={{
        background: '#fff', borderRadius: '1.25rem', padding: '2.5rem 2rem',
        width: '100%', maxWidth: '400px',
        boxShadow: '0 20px 60px rgba(0,0,0,.18)',
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: '.5rem',
            background: '#c73b82', color: '#fff', borderRadius: '.75rem',
            padding: '.5rem 1rem', marginBottom: '.75rem',
          }}>
            <span style={{ fontWeight: 800, fontSize: '1rem', letterSpacing: '-.5px' }}>GO</span>
          </div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', margin: '0 0 .25rem' }}>
            MENTORIA_TEGO
          </h1>
          <p style={{ fontSize: '.8rem', color: '#888', margin: 0 }}>
            Preparação FEBRASGO · Ginecologia &amp; Obstetrícia
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ fontSize: '.8rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.4rem' }}>
              E-mail
            </label>
            <input
              type="email" required value={email} onChange={e => setEmail(e.target.value)}
              placeholder="seu@email.com" autoComplete="email"
              style={{
                width: '100%', padding: '.75rem 1rem', border: '1.5px solid #e0e0e8',
                borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box',
                outline: 'none',
              }}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#e0e0e8')}
            />
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label style={{ fontSize: '.8rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.4rem' }}>
              Senha
            </label>
            <input
              type="password" required value={senha} onChange={e => setSenha(e.target.value)}
              placeholder="••••••••" autoComplete="current-password"
              style={{
                width: '100%', padding: '.75rem 1rem', border: '1.5px solid #e0e0e8',
                borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box',
                outline: 'none',
              }}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#e0e0e8')}
            />
          </div>

          {erro && (
            <div style={{
              background: '#fff0f3', border: '1px solid #fca5a5', borderRadius: '.5rem',
              padding: '.6rem .9rem', marginBottom: '1rem', fontSize: '.82rem', color: '#c0392b',
            }}>
              ⚠️ {erro}
            </div>
          )}

          <button
            type="submit" disabled={loading}
            style={{
              width: '100%', padding: '.85rem',
              background: loading ? '#d9a0bc' : '#c73b82',
              color: '#fff', border: 'none', borderRadius: '.6rem', fontSize: '.95rem',
              fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? '⏳ Autenticando...' : '→ Entrar'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '.75rem', color: '#aaa' }}>
          Acesso exclusivo para membros cadastrados
        </p>
      </div>
    </div>
  );
}
