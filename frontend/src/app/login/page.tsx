'use client';
import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

// ─── Cookie helpers ───────────────────────────────────────────────────────
function setAuthCookie() {
  document.cookie = 'mt_auth=1; path=/; max-age=86400; SameSite=Strict';
}
function clearAuthCookie() {
  document.cookie = 'mt_auth=; path=/; max-age=0; SameSite=Strict';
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

// ─── Registrar biometria após login com senha ─────────────────────────────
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
        user: {
          id: b64urlToBuf(opts.user.id),
          name: opts.user.name,
          displayName: opts.user.displayName,
        },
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

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [offerBio, setOfferBio] = useState(false);
  const [pendingToken, setPendingToken] = useState('');
  const [hasCred, setHasCred] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('mt_token');
    if (token) { setAuthCookie(); router.replace(nextRoute); return; }
    clearAuthCookie();
    const supported = waSupported();
    setBioAvailable(supported);
    setHasCred(supported && hasLocalCredential());
  }, []);

  // ── Login com senha ──────────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setErro('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, senha }),
      });
      const data = await res.json();
      if (!res.ok) { setErro(data.detail || 'Email ou senha incorretos'); return; }

      localStorage.setItem('mt_token', data.access_token);
      localStorage.setItem('mt_user', JSON.stringify({ id: data.id, nome: data.nome, email: data.email, role: data.role }));
      setAuthCookie();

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
    setAuthCookie();
    router.replace(nextRoute);
  }

  // ── Cadastrar biometria ──────────────────────────────────────────────────
  async function handleRegisterBio() {
    setBioLoading(true); setErro('');
    const result = await registerBiometric(pendingToken);
    setBioLoading(false);
    if (result.credentialId) {
      localStorage.setItem('mt_webauthn_cred', result.credentialId);
    }
    if (!result.ok) setErro(result.error || 'Não foi possível cadastrar');
    router.replace(nextRoute);
  }

  // ── Tela de oferta biométrica ─────────────────────────────────────────────
  if (offerBio) {
    return (
      <div style={outer}>
        <div style={card}>
          <div style={{ textAlign: 'center', fontSize: '3.5rem', marginBottom: '.5rem' }}>🔐</div>
          <h2 style={{ textAlign: 'center', margin: '0 0 .5rem', fontSize: '1.1rem', color: '#1a1a2e' }}>
            Ativar Face ID / Biometria?
          </h2>
          <p style={{ fontSize: '.85rem', color: '#888', textAlign: 'center', margin: '0 0 1.5rem', lineHeight: 1.6 }}>
            Na próxima visita, entre com seu rosto ou impressão digital — sem digitar senha.
          </p>
          {erro && <div style={erroBox}>⚠️ {erro}</div>}
          <button onClick={handleRegisterBio} disabled={bioLoading} style={{ ...btn, background: '#c73b82', color: '#fff', marginBottom: '.75rem' }}>
            {bioLoading ? '⏳ Registrando...' : '🔐 Sim, ativar agora'}
          </button>
          <button onClick={() => router.replace(nextRoute)} style={{ ...btn, background: '#f4f6f9', color: '#555' }}>
            Talvez depois
          </button>
        </div>
      </div>
    );
  }

  // ── Tela principal ───────────────────────────────────────────────────────
  return (
    <div style={outer}>
      <div style={card}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '.5rem', background: '#c73b82', color: '#fff', borderRadius: '.75rem', padding: '.5rem 1rem', marginBottom: '.75rem' }}>
            <span style={{ fontWeight: 800, fontSize: '1rem' }}>GO</span>
          </div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1a1a2e', margin: '0 0 .2rem' }}>MENTORIA_TEGO</h1>
          <p style={{ fontSize: '.8rem', color: '#888', margin: 0 }}>Preparação FEBRASGO · Ginecologia &amp; Obstetrícia</p>
        </div>

        {/* Face ID — só mostra se tem credencial registrada neste dispositivo */}
        {bioAvailable && hasCred && (
          <>
            <button onClick={handleBiometric} disabled={bioLoading}
              style={{ ...btn, background: '#1a1a2e', color: '#fff', marginBottom: '1.25rem', fontSize: '1rem' }}>
              {bioLoading ? '⏳ Verificando...' : '🔐 Entrar com Face ID / Biometria'}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', marginBottom: '1.25rem' }}>
              <div style={{ flex: 1, height: '1px', background: '#e8e8ee' }} />
              <span style={{ fontSize: '.75rem', color: '#bbb' }}>ou com senha</span>
              <div style={{ flex: 1, height: '1px', background: '#e8e8ee' }} />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <label style={lbl}>E-mail</label>
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)}
              placeholder="seu@email.com" autoComplete="email" style={inp}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#d5dce5')} />
          </div>
          <div style={{ marginBottom: '1.5rem' }}>
            <label style={lbl}>Senha</label>
            <input type="password" required value={senha} onChange={e => setSenha(e.target.value)}
              placeholder="••••••••" autoComplete="current-password" style={inp}
              onFocus={e => (e.target.style.borderColor = '#c73b82')}
              onBlur={e => (e.target.style.borderColor = '#d5dce5')} />
          </div>

          {erro && <div style={erroBox}>⚠️ {erro}</div>}

          <button type="submit" disabled={loading}
            style={{ ...btn, background: loading ? '#d9a0bc' : '#c73b82', color: '#fff' }}>
            {loading ? '⏳ Autenticando...' : '→ Entrar'}
          </button>
        </form>

        {bioAvailable && !hasCred && (
          <p style={{ textAlign: 'center', marginTop: '1rem', fontSize: '.73rem', color: '#bbb' }}>
            Após entrar, você pode ativar acesso por Face ID / Biometria
          </p>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', margin: '1.25rem 0 .75rem' }}>
          <div style={{ flex: 1, height: '1px', background: '#e8e8ee' }} />
          <span style={{ fontSize: '.75rem', color: '#bbb' }}>ou</span>
          <div style={{ flex: 1, height: '1px', background: '#e8e8ee' }} />
        </div>

        <button
          onClick={() => { if (typeof window !== 'undefined') window.location.href = '/register'; }}
          style={{ ...btn, background: '#f4f6f9', color: '#c73b82', border: '1.5px solid #e8c0d8', marginBottom: '.5rem' }}
        >
          + Solicitar cadastro
        </button>

        <p style={{ textAlign: 'center', marginTop: '.5rem', fontSize: '.72rem', color: '#ccc' }}>
          Acesso exclusivo para membros cadastrados
        </p>
      </div>
    </div>
  );
}

// ─── Page wrapper com Suspense (exigido pelo useSearchParams no App Router) ──
export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#c73b82 0%,#8b1a5a 100%)' }} />}>
      <LoginContent />
    </Suspense>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────
const outer: React.CSSProperties = {
  minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: 'linear-gradient(135deg,#c73b82 0%,#8b1a5a 100%)', padding: '1rem',
};
const card: React.CSSProperties = {
  background: '#fff', borderRadius: '1.25rem', padding: '2.5rem 2rem',
  width: '100%', maxWidth: '400px', boxShadow: '0 20px 60px rgba(0,0,0,.18)',
};
const lbl: React.CSSProperties = { fontSize: '.8rem', fontWeight: 600, color: '#444', display: 'block', marginBottom: '.4rem' };
const inp: React.CSSProperties = {
  width: '100%', padding: '.75rem 1rem', border: '1.5px solid #d5dce5',
  borderRadius: '.6rem', fontSize: '.9rem', boxSizing: 'border-box', outline: 'none',
};
const btn: React.CSSProperties = {
  width: '100%', padding: '.85rem', border: 'none', borderRadius: '.6rem',
  fontSize: '.95rem', fontWeight: 700, cursor: 'pointer', display: 'block', textAlign: 'center',
  touchAction: 'manipulation',
};
const erroBox: React.CSSProperties = {
  background: '#fff0f3', border: '1px solid #fca5a5', borderRadius: '.5rem',
  padding: '.6rem .9rem', marginBottom: '1rem', fontSize: '.82rem', color: '#c0392b',
};
