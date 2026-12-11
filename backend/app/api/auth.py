import json
import logging
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

from app.services.db import get_pool

# WebAuthn
try:
    import webauthn
    from webauthn.helpers import bytes_to_base64url, base64url_to_bytes
    from webauthn.helpers.structs import (
        AuthenticatorSelectionCriteria,
        AuthenticatorAttachment,
        ResidentKeyRequirement,
        UserVerificationRequirement,
        AttestationConveyancePreference,
        PublicKeyCredentialDescriptor,
    )
    WEBAUTHN_OK = True
except ImportError:
    WEBAUTHN_OK = False

router = APIRouter()
logger = logging.getLogger(__name__)

SECRET_KEY = os.getenv("JWT_SECRET", "mentoria-tego-dev-secret-change-in-prod")
ALGORITHM = "HS256"
TOKEN_EXPIRE_HOURS = 24

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)


def criar_token(data: dict) -> str:
    exp = datetime.utcnow() + timedelta(hours=TOKEN_EXPIRE_HOURS)
    return jwt.encode({**data, "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)


async def get_usuario_atual(token: str = Depends(oauth2_scheme)):
    if not token:
        raise HTTPException(status_code=401, detail="Token não fornecido")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Token inválido")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido ou expirado")

    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, ativo, bio, avatar_url FROM usuarios WHERE id = $1 AND ativo = true",
        user_id,
    )
    if not row:
        raise HTTPException(status_code=401, detail="Usuário não encontrado")
    return dict(row)


class LoginReq(BaseModel):
    email: str
    senha: str


class RegisterReq(BaseModel):
    nome: str
    email: str
    senha: str
    role: str = "aluno"
    especialidade: Optional[str] = None


# ---------------------------------------------------------------------------
# Email — notificação de cadastro pendente
# ---------------------------------------------------------------------------

BREVO_API_KEY = os.getenv("BREVO_API_KEY", os.getenv("SMTP_PASS", ""))
SMTP_USER = os.getenv("SMTP_USER", "mh.cuidarsaude@gmail.com")
NOTIFY_EMAIL = os.getenv("MASTER_EMAIL", "mh.cuidarsaude@gmail.com")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://pepmh2.vercel.app")


def _send_email_sync(to: str, subject: str, body: str) -> None:
    if not BREVO_API_KEY:
        logger.warning("BREVO_API_KEY não configurado — e-mail ignorado")
        return
    try:
        import httpx
        payload = {
            "sender": {"name": "MENTORIA_TEGO", "email": SMTP_USER},
            "to": [{"email": to}],
            "subject": subject,
            "htmlContent": body,
        }
        resp = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
            json=payload,
            timeout=20,
        )
        if resp.status_code in (200, 201):
            logger.info("E-mail enviado via Brevo API para %s: %s", to, subject)
        else:
            logger.error("Brevo API erro %s: %s", resp.status_code, resp.text[:200])
    except Exception as exc:
        logger.error("Falha ao enviar e-mail: %s", exc)


def _build_response(row: dict) -> dict:
    token = criar_token({"sub": str(row["id"]), "role": row["role"], "nome": row["nome"]})
    return {
        "access_token": token,
        "token_type": "bearer",
        "id": str(row["id"]),
        "nome": row["nome"],
        "email": row["email"],
        "role": row["role"],
    }


@router.post("/login")
async def login(req: LoginReq):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, senha_hash, ativo, cadastro_status FROM usuarios WHERE email = $1",
        req.email.lower().strip(),
    )
    if not row:
        raise HTTPException(status_code=401, detail="Email ou senha incorretos")
    if not pwd_ctx.verify(req.senha, row["senha_hash"]):
        raise HTTPException(status_code=401, detail="Email ou senha incorretos")
    if not row["ativo"]:
        status = row.get("cadastro_status", "pendente")
        if status == "pendente":
            raise HTTPException(
                status_code=403,
                detail="Seu cadastro está aguardando aprovação do administrador. Você receberá um e-mail quando for aprovado.",
            )
        raise HTTPException(status_code=403, detail="Acesso negado. Entre em contato com o administrador.")

    return _build_response(dict(row))


@router.post("/register")
async def register(req: RegisterReq):
    """Cadastro público — cria usuário com ativo=false, pendente de aprovação."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    email_norm = req.email.lower().strip()
    existe = await pool.fetchval("SELECT id FROM usuarios WHERE email = $1", email_norm)
    if existe:
        raise HTTPException(status_code=409, detail="E-mail já cadastrado")

    if req.role not in ("aluno", "professor", "mentor"):
        raise HTTPException(status_code=400, detail="Perfil inválido")

    h = pwd_ctx.hash(req.senha)
    await pool.execute(
        """INSERT INTO usuarios (nome, email, senha_hash, role, ativo, cadastro_status)
           VALUES ($1, $2, $3, $4, false, 'pendente')""",
        req.nome.strip(), email_norm, h, req.role,
    )

    # Notifica master por e-mail (não bloqueia a resposta)
    import threading
    papel = {"aluno": "Aluno", "professor": "Professor", "mentor": "Mentor"}.get(req.role, req.role)
    corpo = f"""
    <h2>🔔 Novo cadastro aguardando aprovação — MENTORIA_TEGO</h2>
    <p><b>Nome:</b> {req.nome}</p>
    <p><b>E-mail:</b> {email_norm}</p>
    <p><b>Perfil solicitado:</b> {papel}</p>
    <p>
      <a href="{FRONTEND_URL}/admin/usuarios?filtro=pendente"
         style="background:#c73b82;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;">
        ✅ Aprovar no painel admin
      </a>
    </p>
    <hr><small>MENTORIA_TEGO · Preparação FEBRASGO</small>
    """
    threading.Thread(
        target=_send_email_sync,
        args=(NOTIFY_EMAIL, f"[MENTORIA_TEGO] Novo cadastro: {req.nome}", corpo),
        daemon=True,
    ).start()

    return {"ok": True, "message": "Cadastro recebido! Aguarde a aprovação do administrador."}


@router.post("/token")
async def login_form(form: OAuth2PasswordRequestForm = Depends()):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, senha_hash, ativo FROM usuarios WHERE email = $1",
        form.username.lower().strip(),
    )
    if not row or not row["ativo"] or not pwd_ctx.verify(form.password, row["senha_hash"]):
        raise HTTPException(status_code=401, detail="Credenciais incorretas")

    data = _build_response(dict(row))
    return {"access_token": data["access_token"], "token_type": "bearer"}


@router.get("/me")
async def me(usuario=Depends(get_usuario_atual)):
    return usuario


# ---------------------------------------------------------------------------
# WebAuthn — Face ID / impressão digital
# ---------------------------------------------------------------------------

RP_ID     = os.getenv("WEBAUTHN_RP_ID", "pepmh2.vercel.app")
RP_NAME   = os.getenv("WEBAUTHN_RP_NAME", "MENTORIA_TEGO")
WA_ORIGIN = os.getenv("WEBAUTHN_ORIGIN", "https://pepmh2.vercel.app")
WA_TTL    = 90  # segundos

# Cache em memória de desafios pendentes: {chave: (challenge_bytes, expiry)}
_wa_challenges: dict[str, tuple[bytes, float]] = {}


def _store_challenge(key: str, challenge: bytes) -> None:
    _wa_challenges[key] = (challenge, time.time() + WA_TTL)


def _pop_challenge(key: str) -> Optional[bytes]:
    entry = _wa_challenges.pop(key, None)
    if not entry:
        return None
    challenge, expiry = entry
    if time.time() > expiry:
        return None
    return challenge


def _require_webauthn():
    if not WEBAUTHN_OK:
        raise HTTPException(status_code=501, detail="WebAuthn não disponível neste servidor")


# --- Registro: gera opções ---------------------------------------------------

@router.post("/webauthn/register-options")
async def webauthn_register_options(usuario=Depends(get_usuario_atual)):
    _require_webauthn()
    user_id = str(usuario["id"])
    options = webauthn.generate_registration_options(
        rp_id=RP_ID,
        rp_name=RP_NAME,
        user_id=user_id.encode(),
        user_name=usuario["email"],
        user_display_name=usuario["nome"],
        attestation=AttestationConveyancePreference.NONE,
        authenticator_selection=AuthenticatorSelectionCriteria(
            authenticator_attachment=AuthenticatorAttachment.PLATFORM,
            resident_key=ResidentKeyRequirement.REQUIRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        timeout=60000,
    )
    _store_challenge(f"reg:{user_id}", options.challenge)
    return json.loads(webauthn.options_to_json(options))


# --- Registro: verifica e persiste -------------------------------------------

@router.post("/webauthn/register")
async def webauthn_register(body: dict, usuario=Depends(get_usuario_atual)):
    _require_webauthn()
    user_id = str(usuario["id"])
    challenge = _pop_challenge(f"reg:{user_id}")
    if not challenge:
        raise HTTPException(status_code=400, detail="Desafio expirado — tente novamente")

    try:
        from webauthn.helpers.structs import RegistrationCredential
        cred = RegistrationCredential.parse_raw(json.dumps(body))
        verification = webauthn.verify_registration_response(
            credential=cred,
            expected_challenge=challenge,
            expected_rp_id=RP_ID,
            expected_origin=WA_ORIGIN,
            require_user_verification=True,
        )
    except Exception as e:
        logger.warning("WebAuthn register fail: %s", e)
        raise HTTPException(status_code=400, detail="Verificação biométrica falhou")

    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    cred_id_b64 = bytes_to_base64url(verification.credential_id)
    device_name = body.get("deviceName", "Dispositivo desconhecido")

    await pool.execute(
        """
        INSERT INTO webauthn_credentials (usuario_id, credential_id, public_key, sign_count, device_name)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (credential_id) DO UPDATE
          SET public_key = EXCLUDED.public_key,
              sign_count = EXCLUDED.sign_count,
              device_name = EXCLUDED.device_name
        """,
        user_id, cred_id_b64, verification.credential_public_key,
        verification.sign_count, device_name,
    )
    return {"ok": True, "credentialId": cred_id_b64}


# --- Autenticação: gera opções -----------------------------------------------

@router.post("/webauthn/login-options")
async def webauthn_login_options():
    _require_webauthn()
    options = webauthn.generate_authentication_options(
        rp_id=RP_ID,
        allow_credentials=[],  # discoverable — browser mostra lista de passkeys
        user_verification=UserVerificationRequirement.REQUIRED,
        timeout=60000,
    )
    # Chave = base64url do challenge para o cliente devolver
    challenge_key = bytes_to_base64url(options.challenge)
    _store_challenge(f"auth:{challenge_key}", options.challenge)
    return json.loads(webauthn.options_to_json(options))


# --- Autenticação: verifica e retorna JWT ------------------------------------

@router.post("/webauthn/login")
async def webauthn_login(body: dict):
    _require_webauthn()
    # Cliente devolve o challengeKey que recebeu nas opções
    challenge_key = body.pop("challengeKey", None)
    if not challenge_key:
        raise HTTPException(status_code=400, detail="challengeKey ausente")

    challenge = _pop_challenge(f"auth:{challenge_key}")
    if not challenge:
        raise HTTPException(status_code=400, detail="Desafio expirado — tente novamente")

    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    cred_id = body.get("id", "")
    row = await pool.fetchrow(
        """
        SELECT wc.id, wc.public_key, wc.sign_count,
               u.id as usuario_id, u.nome, u.email, u.role, u.ativo
        FROM webauthn_credentials wc
        JOIN usuarios u ON u.id = wc.usuario_id
        WHERE wc.credential_id = $1 AND u.ativo = true
        """,
        cred_id,
    )
    if not row:
        raise HTTPException(status_code=401, detail="Credencial biométrica não encontrada")

    try:
        from webauthn.helpers.structs import AuthenticationCredential
        cred = AuthenticationCredential.parse_raw(json.dumps(body))
        verification = webauthn.verify_authentication_response(
            credential=cred,
            expected_challenge=challenge,
            expected_rp_id=RP_ID,
            expected_origin=WA_ORIGIN,
            credential_public_key=bytes(row["public_key"]),
            credential_current_sign_count=row["sign_count"],
            require_user_verification=True,
        )
    except Exception as e:
        logger.warning("WebAuthn auth fail: %s", e)
        raise HTTPException(status_code=401, detail="Verificação biométrica falhou")

    # Atualiza sign_count
    await pool.execute(
        "UPDATE webauthn_credentials SET sign_count = $1 WHERE id = $2",
        verification.new_sign_count, row["id"],
    )

    token = criar_token({
        "sub": str(row["usuario_id"]),
        "role": row["role"],
        "nome": row["nome"],
    })
    return {
        "access_token": token,
        "token_type": "bearer",
        "id": str(row["usuario_id"]),
        "nome": row["nome"],
        "email": row["email"],
        "role": row["role"],
    }
