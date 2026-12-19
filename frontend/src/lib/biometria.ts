// Face ID / digital (WebAuthn): usado no login e em Meus dados.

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
export function waSupported(): boolean {
  return typeof window !== 'undefined' && !!window.PublicKeyCredential;
}

const CHAVE = 'mt_webauthn_cred';   // qual credencial é a deste aparelho
export const credencialLocal = (): string | null => (typeof window !== 'undefined' ? localStorage.getItem(CHAVE) : null);
export const esquecerCredencialLocal = () => localStorage.removeItem(CHAVE);

/** Só oferece ativar onde há Face ID, digital ou equivalente de verdade. */
export async function temBiometriaNoAparelho(): Promise<boolean> {
  try { return waSupported() && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch { return false; }
}

// ─── Login com biometria ──────────────────────────────────────────────────
export async function loginWithBiometric(): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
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

/** Cadastra a biometria deste aparelho e guarda qual é a credencial dele. */
export async function ativarBiometria(token: string): Promise<{ ok: boolean; credentialId?: string; error?: string }> {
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
    localStorage.setItem(CHAVE, data.credentialId);
    return { ok: true, credentialId: data.credentialId };
  } catch (err: unknown) {
    const name = (err as { name?: string }).name;
    if (name === 'NotAllowedError') return { ok: false, error: 'Biometria cancelada' };
    return { ok: false, error: 'Erro ao registrar biometria' };
  }
}
