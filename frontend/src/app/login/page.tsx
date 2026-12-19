'use client';
import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Rodape from '@/components/Rodape';

// ─── Cookie helpers ───────────────────────────────────────────────────────
function setAuthCookie(token?: string) {
  // Session cookie — sem max-age, some ao fechar o browser
  document.cookie = 'mt_auth2=1; path=/; SameSite=Strict';
  // Token também em cookie de sessão: os intermediários (/api/...) usam quando a tela não manda o cabeçalho
  if (token) document.cookie = `mt_tok=${encodeURIComponent(token)}; path=/; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`;
}
function clearAuthCookie() {
  document.cookie = 'mt_auth2=; path=/; max-age=0; SameSite=Strict';
  document.cookie = 'mt_tok=; path=/; max-age=0; SameSite=Strict';
}

// ─── WebAuthn helpers ─────────────────────────────────────────────────────
function bufToB64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlToBuf(b64: string): ArrayBuffer {
  const base64 = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=');
  const binary = atob(padded);
  const buf = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) buf[i] = binary.charCodeAt(i);
  return buf.buffer;
}
function waSupported(): boolean {
  return typeof window !== 'undefined' && !!window.PublicKeyCredential;
}
function hasLocalCredential(): boolean {
  return !!(typeof window !== 'undefined' && localStorage.getItem('mt_webauthn_cred'));
}

// ─── Login com biometria ──────────────────────────────────────────────────
async function loginWithBiometric(): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  try {
    const optRes = await fetch('/api/auth/webauthn/login-options', { method: 'POST' });
    if (!optRes.ok) return { ok: false, error: 'Servidor indisponível' };
    const opts = await optRes.json();
    const challengeKey: string = opts.challenge;
    const credential = await navigator.credentials.get({
      publicKey: {
        challenge: b64urlToBuf(opts.challenge),
        rpId: opts.rpId,
        allowCredentials: (opts.allowCredentials ?? []).map((c: { id: string; type: string }) => ({
          id: b64urlToBuf(c.id),
          type: c.type as PublicKeyCredentialType,
        })),
        userVerification: 'required',
        timeout: 60000,
      },
    }) as PublicKeyCredential | null;
    if (!credential) return { ok: false, error: 'Cancelado pelo usuário' };
    const assertionRes = credential.response as AuthenticatorAssertionResponse;
    const payload = {
      id: credential.id,
      rawId: bufToB64url(credential.rawId),
      type: credential.type,
      challengeKey,
      response: {
        authenticatorData: bufToB64url(assertionRes.authenticatorData),
        clientDataJSON: bufToB64url(assertionRes.clientDataJSON),
        signature: bufToB64url(assertionRes.signature),
        userHandle: assertionRes.userHandle ? bufToB64url(assertionRes.userHandle) : null,
      },
    };
    const verRes = await fetch('/api/auth/webauthn/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await verRes.json();
    if (!verRes.ok) return { ok: false, error: data.detail || 'Falha na verificação' };
    return { ok: true, data };
  } catch (err: unknown) {
    const name = (err as { name?: string }).name;
    if (name === 'NotAllowedError') return { ok: false, error: 'Biometria cancelada' };
    return { ok: false, error: 'Erro ao usar biometria' };
  }
}

async function registerBiometric(token: string): Promise<{ ok: boolean; credentialId?: string; error?: string }> {
  try {
    const optRes = await fetch('/api/auth/webauthn/register-options', {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
    });
    if (!optRes.ok) return { ok: false, error: 'Servidor indisponível' };
    const opts = await optRes.json();
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: b64urlToBuf(opts.challenge),
        rp: { name: opts.rp.name, id: opts.rp.id },
        user: { id: b64urlToBuf(opts.user.id), name: opts.user.name, displayName: opts.user.displayName },
        pubKeyCredParams: opts.pubKeyCredParams,
        authenticatorSelection: {
          authenticatorAttachment: 'platform' as AuthenticatorAttachment,
          residentKey: 'required' as ResidentKeyRequirement,
          userVerification: 'required' as UserVerificationRequirement,
        },
        timeout: 60000,
      },
    }) as PublicKeyCredential | null;
    if (!credential) return { ok: false, error: 'Cancelado' };
    const attRes = credential.response as AuthenticatorAttestationResponse;
    const ua = navigator.userAgent;
    const deviceName = ua.includes('iPhone') ? 'iPhone — Face ID'
      : ua.includes('iPad') ? 'iPad — Face ID'
      : ua.includes('Mac') ? 'Mac — Touch ID'
      : ua.includes('Android') ? 'Android — Biometria'
      : 'Dispositivo desconhecido';
    const payload = {
      id: credential.id,
      rawId: bufToB64url(credential.rawId),
      type: credential.type,
      deviceName,
      response: {
        attestationObject: bufToB64url(attRes.attestationObject),
        clientDataJSON: bufToB64url(attRes.clientDataJSON),
      },
    };
    const verRes = await fetch('/api/auth/webauthn/register', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await verRes.json();
    if (!verRes.ok) return { ok: false, error: data.detail || 'Falha no registro' };
    return { ok: true, credentialId: data.credentialId };
  } catch (err: unknown) {
    const name = (err as { name?: string }).name;
    if (name === 'NotAllowedError') return { ok: false, error: 'Biometria cancelada' };
    return { ok: false, error: 'Erro ao registrar biometria' };
  }
}

// ─── Componente principal ─────────────────────────────────────────────────
function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const nextRoute = params.get('next') || '/';
  const tabParam = params.get('tab');

  const [tab, setTab] = useState<'entrar' | 'cadastro'>(tabParam === 'cadastro' ? 'cadastro' : 'entrar');

  // Login state
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [offerBio, setOfferBio] = useState(false);
  const [pendingToken, setPendingToken] = useState('');
  const [hasCred, setHasCred] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);

  // Cadastro state
  const [cNome, setCNome] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cSenha, setCSenha] = useState('');
  const [cConfirmar, setCConfirmar] = useState('');
  const [cRole, setCRole] = useState('aluno');
  const [cLoading, setCLoading] = useState(false);
  const [cErro, setCErro] = useState('');
  const [cSucesso, setCSucesso] = useState('');
  const [showCSenha, setShowCSenha] = useState(false);

  // Confirmação de e-mail por código
  const [confEmail, setConfEmail] = useState('');
  const [confCodigo, setConfCodigo] = useState('');
  const [confMsg, setConfMsg] = useState('');
  const [confErro, setConfErro] = useState('');
  const [confLoading, setConfLoading] = useState(false);
  const [espera, setEspera] = useState(0);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera(e => e - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function confirmarCodigo(e: React.FormEvent) {
    e.preventDefault();
    setConfErro(''); setConfLoading(true);
    try {
      const res = await fetch('/api/auth/confirmar-email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: confEmail, codigo: confCodigo }),
      });
      const data = await res.json();
      if (!res.ok) { setConfErro(data.detail || 'Código incorreto.'); return; }
      setConfEmail(''); setConfCodigo('');
      setCSucesso(data.aprovado ? 'E-mail confirmado! Você já pode entrar.' : (data.message || 'E-mail confirmado!'));
    } catch { setConfErro('Erro de conexão. Tente novamente.'); }
    finally { setConfLoading(false); }
  }

  async function reenviarCodigo() {
    setConfErro(''); setConfMsg('');
    try {
      const res = await fetch('/api/auth/reenviar-codigo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: confEmail }),
      });
      const data = await res.json();
      if (!res.ok) { setConfErro(data.detail || 'Não foi possível reenviar.'); return; }
      setConfMsg('Enviamos um código novo. Confira também a caixa de spam.');
      setEspera(60);
    } catch { setConfErro('Erro de conexão. Tente novamente.'); }
  }

  useEffect(() => {
    // Sempre exige login — limpa sessão anterior ao chegar na tela
    clearAuthCookie();
    localStorage.removeItem('mt_token');
    localStorage.removeItem('mt_user');
    const supported = waSupported();
    setBioAvailable(supported);
    setHasCred(supported && hasLocalCredential());
  }, []);

  function switchTab(t: 'entrar' | 'cadastro') {
    setTab(t);
    setErro(''); setCErro('');
  }

  // ── Login com senha ──────────────────────────────────────────────────────
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setErro('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, senha }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && typeof data.detail === 'string' && data.detail.startsWith('Confirme seu e-mail')) {
          setConfEmail(email.trim().toLowerCase());
          setConfMsg('Falta confirmar seu e-mail. Digite o código que enviamos ou peça um novo.');
          setConfErro(''); setConfCodigo('');
          return;
        }
        setErro(data.detail || 'Email ou senha incorretos'); return;
      }
      localStorage.setItem('mt_token', data.access_token);
      localStorage.setItem('mt_user', JSON.stringify({ id: data.id, nome: data.nome, email: data.email, role: data.role }));
      setAuthCookie(data.access_token);
      if (bioAvailable && !hasLocalCredential()) {
        setPendingToken(data.access_token);
        setOfferBio(true);
      } else {
        router.replace(nextRoute);
      }
    } catch { setErro('Erro de conexão. Tente novamente.'); }
    finally { setLoading(false); }
  }

  // ── Login com biometria ──────────────────────────────────────────────────
  async function handleBiometric() {
    setBioLoading(true); setErro('');
    const result = await loginWithBiometric();
    setBioLoading(false);
    if (!result.ok) { setErro(result.error || 'Falha na biometria'); return; }
    const data = result.data!;
    localStorage.setItem('mt_token', data.access_token as string);
    localStorage.setItem('mt_user', JSON.stringify({ id: data.id, nome: data.nome, email: data.email, role: data.role }));
    setAuthCookie(data.access_token as string);
    router.replace(nextRoute);
  }

  // ── Cadastrar biometria ──────────────────────────────────────────────────
  async function handleRegisterBio() {
    setBioLoading(true); setErro('');
    const result = await registerBiometric(pendingToken);
    setBioLoading(false);
    if (result.credentialId) localStorage.setItem('mt_webauthn_cred', result.credentialId);
    router.replace(nextRoute);
  }

  // ── Cadastro ─────────────────────────────────────────────────────────────
  async function handleCadastro(e: React.FormEvent) {
    e.preventDefault();
    setCErro(''); setCSucesso('');
    if (cSenha.length < 6) { setCErro('A senha deve ter pelo menos 6 caracteres.'); return; }
    if (cSenha !== cConfirmar) { setCErro('As senhas não coincidem.'); return; }
    setCLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: cNome, email: cEmail, senha: cSenha, role: cRole }),
      });
      const data = await res.json();
      if (!res.ok) { setCErro(data.detail || 'Erro ao cadastrar.'); return; }
      if (data.precisa_confirmar) {
        setConfEmail(data.email || cEmail.trim().toLowerCase());
        setConfMsg(data.message || 'Enviamos um código para o seu e-mail.');
        setConfErro(''); setConfCodigo('');
        setEspera(data.enviado ? 60 : 0);
        return;
      }
      setCSucesso(data.message || 'Cadastro enviado! Aguarde a aprovação.');
    } catch { setCErro('Erro de conexão. Tente novamente.'); }
    finally { setCLoading(false); }
  }

  // ── Tela de oferta biométrica ─────────────────────────────────────────────
  if (offerBio) {
    return (
      <div style={outer}>
        <div style={card}>
          <div style={{ textAlign: 'center', fontSize: '3rem', marginBottom: '.5rem' }}>🔐</div>
          <h2 style={{ textAlign: 'center', margin: '0 0 .5rem', fontSize: '1.1rem', color: '#8b1a5a' }}>
            Ativar Face ID / Biometria?
          </h2>
          <p style={{ fontSize: '.85rem', color: '#888', textAlign: 'center', margin: '0 0 1.5rem', lineHeight: 1.6 }}>
            Na próxima visita, entre com seu rosto ou impressão digital — sem digitar senha.
          </p>
          {erro && <div style={erroBox}>{erro}</div>}
          <button onClick={handleRegisterBio} disabled={bioLoading} style={{ ...btn, background: '#c73b82', color: '#fff', marginBottom: '.75rem' }}>
            {bioLoading ? 'Registrando...' : '🔐 Sim, ativar agora'}
          </button>
          <button onClick={() => router.replace(nextRoute)} style={{ ...btn, background: '#f1f5f9', color: '#555' }}>
            Talvez depois
          </button>
        </div>
        <Rodape style={{ color: '#fff', marginTop: '1.25rem', maxWidth: '400px' }} />
      </div>
    );
  }

  // ── Confirmação de e-mail ───────────────────────────────────────────────
  if (confEmail) {
    return (
      <div style={outer}>
        <div style={card}>
          <div style={{ textAlign: 'center', fontSize: '3rem', marginBottom: '.5rem' }}>📧</div>
          <h2 style={{ textAlign: 'center', color: '#8b1a5a', margin: '0 0 .5rem', fontSize: '1.1rem' }}>
            Confirme seu e-mail
          </h2>
          <p style={{ textAlign: 'center', color: '#555', fontSize: '.88rem', lineHeight: 1.6, margin: '0 0 1rem' }}>
            {confMsg} <br /><strong>{confEmail}</strong>
          </p>
          <form onSubmit={confirmarCodigo}>
            <input
              value={confCodigo}
              onChange={e => setConfCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric" autoComplete="one-time-code" placeholder="000000" aria-label="Código de 6 números"
              style={{ width: '100%', boxSizing: 'border-box', textAlign: 'center', fontSize: '1.6rem', letterSpacing: '.5em',
                       padding: '.7rem', border: '1.5px solid #e2e8f0', borderRadius: '.6rem', marginBottom: '.75rem' }}
            />
            {confErro && <div style={erroBox}>{confErro}</div>}
            <button type="submit" disabled={confLoading || confCodigo.length !== 6}
              style={{ ...btn, background: '#c73b82', color: '#fff', opacity: confLoading || confCodigo.length !== 6 ? .6 : 1 }}>
              {confLoading ? 'Confirmando…' : 'Confirmar'}
            </button>
          </form>
          <button onClick={reenviarCodigo} disabled={espera > 0}
            style={{ ...btn, background: '#f3f4f6', color: '#444', marginTop: '.6rem', opacity: espera > 0 ? .6 : 1 }}>
            {espera > 0 ? `Reenviar código em ${espera}s` : 'Reenviar código'}
          </button>
          <p style={{ textAlign: 'center', fontSize: '.78rem', color: '#999', margin: '.9rem 0 .4rem' }}>
            Não chegou? Veja a caixa de spam ou promoções.
          </p>
          <button onClick={() => { setConfEmail(''); setConfErro(''); switchTab('entrar'); }}
            style={{ ...btn, background: 'transparent', color: '#8b1a5a' }}>
            Voltar
          </button>
        </div>
        <Rodape style={{ color: '#fff', marginTop: '1.25rem', maxWidth: '400px' }} />
      </div>
    );
  }

  // ── Sucesso no cadastro ──────────────────────────────────────────────────
  if (cSucesso) {
    return (
      <div style={outer}>
        <div style={card}>
          <div style={{ textAlign: 'center', fontSize: '3rem', marginBottom: '.75rem' }}>✅</div>
          <h2 style={{ textAlign: 'center', color: '#8b1a5a', margin: '0 0 .75rem', fontSize: '1.1rem' }}>
            Cadastro recebido!
          </h2>
          <p style={{ textAlign: 'center', color: '#555', fontSize: '.9rem', lineHeight: 1.6, margin: '0 0 1rem' }}>
            {cSucesso}
          </p>
          <p style={{ textAlign: 'center', fontSize: '.82rem', color: '#999', margin: '0 0 1.5rem' }}>
            Assim que o administrador aprovar, você recebe um e-mail avisando.
          </p>
          <button onClick={() => { setCSucesso(''); switchTab('entrar'); }}
            style={{ ...btn, background: '#c73b82', color: '#fff' }}>
            Ir para o login
          </button>
        </div>
        <Rodape style={{ color: '#fff', marginTop: '1.25rem', maxWidth: '400px' }} />
      </div>
    );
  }

  return (
    <div style={outer}>
      <div style={card}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '48px', height: '48px', background: '#c73b82', borderRadius: '12px', marginBottom: '.6rem' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z" fill="white" opacity="0.3"/>
              <path d="M12 3C7.03 3 3 7.03 3 12s4.03 9 9 9 9-4.03 9-9-4.03-9-9-9zm1 13h-2v-6h2v6zm0-8h-2V6h2v2z" fill="white"/>
            </svg>
          </div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1e293b', margin: '0 0 .2rem' }}>APROVA_TEGO</h1>
          <p style={{ fontSize: '.78rem', color: '#94a3b8', margin: 0 }}>
            Use seu tempo a seu favor
          </p>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '10px', padding: '4px', marginBottom: '1.5rem' }}>
          <button
            onClick={() => switchTab('entrar')}
            style={{
              flex: 1, padding: '.55rem', border: 'none', borderRadius: '8px', cursor: 'pointer',
              fontWeight: 600, fontSize: '.88rem', transition: 'all .2s',
              background: tab === 'entrar' ? '#fff' : 'transparent',
              color: tab === 'entrar' ? '#8b1a5a' : '#64748b',
              boxShadow: tab === 'entrar' ? '0 1px 4px rgba(0,0,0,.1)' : 'none',
            }}
          >
            Entrar
          </button>
          <button
            onClick={() => switchTab('cadastro')}
            style={{
              flex: 1, padding: '.55rem', border: 'none', borderRadius: '8px', cursor: 'pointer',
              fontWeight: 600, fontSize: '.88rem', transition: 'all .2s',
              background: tab === 'cadastro' ? '#fff' : 'transparent',
              color: tab === 'cadastro' ? '#8b1a5a' : '#64748b',
              boxShadow: tab === 'cadastro' ? '0 1px 4px rgba(0,0,0,.1)' : 'none',
            }}
          >
            Criar conta
          </button>
        </div>

        {/* ── Tab: Entrar ── */}
        {tab === 'entrar' && (
          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: '1rem' }}>
              <label style={lbl}>E-mail</label>
              <input type="email" required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="seu@email.com" autoComplete="email" style={inp}
                onFocus={e => (e.target.style.borderColor = '#c73b82')}
                onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
            </div>
            <div style={{ marginBottom: '.5rem' }}>
              <label style={lbl}>Senha</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showSenha ? 'text' : 'password'}
                  required value={senha} onChange={e => setSenha(e.target.value)}
                  placeholder="••••••••" autoComplete="current-password"
                  style={{ ...inp, paddingRight: '2.8rem' }}
                  onFocus={e => (e.target.style.borderColor = '#c73b82')}
                  onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
                <button type="button" onClick={() => setShowSenha(v => !v)}
                  style={{ position: 'absolute', right: '.75rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '0', lineHeight: 1 }}>
                  {showSenha ? '🙈' : '👁'}
                </button>
              </div>
            </div>

            <div style={{ textAlign: 'right', marginBottom: '1.5rem' }}>
              <span style={{ fontSize: '.8rem', color: '#c73b82', cursor: 'pointer', fontWeight: 500 }}
                onClick={() => setErro('Função em breve. Contate o administrador.')}>
                Esqueci minha senha
              </span>
            </div>

            {erro && <div style={erroBox}>{erro}</div>}

            <button type="submit" disabled={loading}
              style={{ ...btn, background: loading ? '#d9a0bc' : '#c73b82', color: '#fff', marginBottom: '1rem' }}>
              {loading ? 'Autenticando...' : 'Entrar'}
            </button>

            <button type="button" onClick={handleBiometric} disabled={bioLoading}
              style={{ ...btn, background: '#fff', color: '#374151', border: '1.5px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.5rem' }}>
              🔒 {bioLoading ? 'Verificando...' : 'Entrar com Face ID ou digital'}
            </button>
            <p style={{ textAlign: 'center', marginTop: '.5rem', fontSize: '.72rem', color: '#94a3b8', lineHeight: 1.5 }}>
              Só funciona depois de ativar em Meus dados (ou Configurações). A senha continua valendo.
            </p>
          </form>
        )}

        {/* ── Tab: Criar conta ── */}
        {tab === 'cadastro' && (
          <form onSubmit={handleCadastro}>
            <div style={{ marginBottom: '.85rem' }}>
              <label style={lbl}>Nome completo</label>
              <input type="text" required value={cNome} onChange={e => setCNome(e.target.value)}
                placeholder="Dra. Maria Silva" autoComplete="name" style={inp}
                onFocus={e => (e.target.style.borderColor = '#c73b82')}
                onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
            </div>
            <div style={{ marginBottom: '.85rem' }}>
              <label style={lbl}>E-mail</label>
              <input type="email" required value={cEmail} onChange={e => setCEmail(e.target.value)}
                placeholder="seu@email.com" autoComplete="email" style={inp}
                onFocus={e => (e.target.style.borderColor = '#c73b82')}
                onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
            </div>
            <div style={{ marginBottom: '.85rem' }}>
              <label style={lbl}>Perfil</label>
              <select value={cRole} onChange={e => setCRole(e.target.value)} style={{ ...inp, cursor: 'pointer', appearance: 'auto' }}>
                <option value="aluno">Aluno / Residente</option>
                <option value="professor">Profissional</option>
                <option value="mentor">Mentor</option>
              </select>
            </div>
            <div style={{ marginBottom: '.85rem' }}>
              <label style={lbl}>Senha</label>
              <div style={{ position: 'relative' }}>
                <input type={showCSenha ? 'text' : 'password'} required value={cSenha} onChange={e => setCSenha(e.target.value)}
                  placeholder="Mínimo 6 caracteres" autoComplete="new-password"
                  style={{ ...inp, paddingRight: '2.8rem' }}
                  onFocus={e => (e.target.style.borderColor = '#c73b82')}
                  onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
                <button type="button" onClick={() => setShowCSenha(v => !v)}
                  style={{ position: 'absolute', right: '.75rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '0', lineHeight: 1 }}>
                  {showCSenha ? '🙈' : '👁'}
                </button>
              </div>
            </div>
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={lbl}>Confirmar senha</label>
              <input type="password" required value={cConfirmar} onChange={e => setCConfirmar(e.target.value)}
                placeholder="Repita a senha" autoComplete="new-password" style={inp}
                onFocus={e => (e.target.style.borderColor = '#c73b82')}
                onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
            </div>
            {cErro && <div style={erroBox}>{cErro}</div>}
            <button type="submit" disabled={cLoading}
              style={{ ...btn, background: cLoading ? '#d9a0bc' : '#c73b82', color: '#fff' }}>
              {cLoading ? 'Enviando...' : 'Solicitar cadastro'}
            </button>
            <p style={{ textAlign: 'center', marginTop: '.75rem', fontSize: '.73rem', color: '#94a3b8', lineHeight: 1.5 }}>
              Sua solicitação será analisada pelo administrador.
            </p>
          </form>
        )}
      </div>
      <Rodape style={{ color: '#fff', marginTop: '1.25rem', maxWidth: '400px' }} />
    </div>
  );
}

// ─── Page wrapper com Suspense ────────────────────────────────────────────
export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#c73b82 0%,#8b1a5a 100%)' }} />}>
      <LoginContent />
    </Suspense>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────
const outer: React.CSSProperties = {
  minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  background: 'linear-gradient(135deg,#c73b82 0%,#8b1a5a 100%)', padding: '1rem',
};
const card: React.CSSProperties = {
  background: '#fff', borderRadius: '1.25rem', padding: '2rem 1.75rem',
  width: '100%', maxWidth: '400px', boxShadow: '0 24px 64px rgba(0,0,0,.22)',
};
const lbl: React.CSSProperties = {
  fontSize: '.78rem', fontWeight: 600, color: '#374151', display: 'block', marginBottom: '.35rem',
};
const inp: React.CSSProperties = {
  width: '100%', padding: '.72rem 1rem', border: '1.5px solid #e2e8f0',
  borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none',
  background: '#f8fafc', transition: 'border-color .15s',
};
const btn: React.CSSProperties = {
  width: '100%', padding: '.82rem', border: 'none', borderRadius: '.6rem',
  fontSize: '.92rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center',
  justifyContent: 'center', textAlign: 'center', touchAction: 'manipulation', boxSizing: 'border-box',
};
const erroBox: React.CSSProperties = {
  background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '.5rem',
  padding: '.6rem .9rem', marginBottom: '1rem', fontSize: '.82rem', color: '#dc2626',
};
