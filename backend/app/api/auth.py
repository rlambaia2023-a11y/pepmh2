import hashlib
import hmac
import json
import logging
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import jwt
from jwt import PyJWTError as JWTError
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

SECRET_KEY = os.getenv("JWT_SECRET") or os.getenv("SECRET_KEY") or ""
if not SECRET_KEY:
    # Sem segredo configurado: usa um aleatório (logins caem ao reiniciar, mas ninguém forja token)
    SECRET_KEY = secrets.token_urlsafe(48)
    logger_ = logging.getLogger(__name__)
    logger_.error("JWT_SECRET não configurado — usando segredo temporário. Configure JWT_SECRET no Railway.")
ALGORITHM = "HS256"
TOKEN_EXPIRE_HOURS = 24

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)


def criar_token(data: dict) -> str:
    exp = datetime.utcnow() + timedelta(hours=TOKEN_EXPIRE_HOURS)
    return jwt.encode({**data, "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)


def _marca_senha(senha_hash: str) -> str:
    """Impressão da senha atual, guardada no token: trocou a senha, os tokens antigos deixam de valer."""
    return hmac.new(SECRET_KEY.encode(), senha_hash.encode(), hashlib.sha256).hexdigest()[:32]


def token_de(row) -> str:
    """Token de sessão. row precisa ter id, role, nome e senha_hash."""
    return criar_token({"sub": str(row["id"]), "role": row["role"], "nome": row["nome"],
                        "sv": _marca_senha(row["senha_hash"])})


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

    try:
        row = await pool.fetchrow(
            "SELECT id, nome, email, role, ativo, bio, avatar_url, senha_hash FROM usuarios WHERE id = $1::uuid AND ativo = true",
            user_id,
        )
    except Exception:
        row = None
    if not row:
        raise HTTPException(status_code=401, detail="Usuário não encontrado")
    usuario = dict(row)
    marca = _marca_senha(usuario.pop("senha_hash"))      # o hash não sai daqui
    # Token sem "sv" é de antes desta regra e vence sozinho em até 24 h
    if "sv" in payload and not hmac.compare_digest(str(payload["sv"]), marca):
        raise HTTPException(status_code=401, detail="Sua senha foi trocada. Entre de novo com a senha nova.")
    return usuario


# Quem pode usar os módulos clínicos (pacientes, prontuário, pré-natal, agenda, teleconsulta e IA clínica).
# Na tela, "professor" aparece como Profissional. Aluno e mentor ficam de fora.
ROLES_CLINICOS = ("admin", "professor")


async def require_clinico(usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ROLES_CLINICOS:
        raise HTTPException(status_code=403, detail="Área clínica: acesso só para profissionais.")
    return usuario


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
NOTIFY_EMAIL = os.getenv("NOTIFY_EMAIL") or os.getenv("MASTER_EMAIL", "mh.cuidarsaude@gmail.com")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://pepmh2.vercel.app")


def _send_email_sync(to: str, subject: str, body: str) -> None:
    """Mantida por compatibilidade: agora usa o serviço com nova tentativa e SMTP reserva."""
    from app.services.email import enviar_email
    enviar_email(to, subject, body)


def _build_response(row: dict) -> dict:
    token = token_de(row)
    return {
        "access_token": token,
        "token_type": "bearer",
        "id": str(row["id"]),
        "nome": row["nome"],
        "email": row["email"],
        "role": row["role"],
    }


# Proteção contra adivinhação de senha: 8 erros no mesmo e-mail em 15 min bloqueiam esse e-mail por 15 min.
# (Sem limite por IP: o login chega pelo servidor da Vercel, que usa poucos IPs para todos os usuários.)
_FALHAS: dict[str, list[float]] = {}
JANELA_FALHAS_S = 15 * 60


def _falhas_recentes(chave: str) -> int:
    agora = time.time()
    lst = [t for t in _FALHAS.get(chave, []) if agora - t < JANELA_FALHAS_S]
    _FALHAS[chave] = lst
    return len(lst)


def _registrar_falha(*chaves: str) -> None:
    agora = time.time()
    for k in chaves:
        _FALHAS.setdefault(k, []).append(agora)
    if len(_FALHAS) > 5000:          # limpeza simples
        for k in list(_FALHAS)[:1000]:
            _FALHAS.pop(k, None)


@router.post("/login")
async def login(req: LoginReq, request: Request):
    ch_email = f"e:{req.email.lower().strip()}"
    if _falhas_recentes(ch_email) >= 8:
        raise HTTPException(status_code=429, detail="Muitas tentativas de login. Aguarde 15 minutos e tente de novo.")
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, senha_hash, ativo, cadastro_status, email_confirmado FROM usuarios WHERE email = $1",
        req.email.lower().strip(),
    )
    if not row or not pwd_ctx.verify(req.senha, row["senha_hash"]):
        _registrar_falha(ch_email)
        raise HTTPException(status_code=401, detail="Email ou senha incorretos")
    _FALHAS.pop(ch_email, None)
    if not row["email_confirmado"]:
        raise HTTPException(
            status_code=403,
            detail="Confirme seu e-mail: digite o código de 6 números que enviamos para a sua caixa de entrada.",
        )
    if not row["ativo"]:
        status = row.get("cadastro_status", "pendente")
        if status == "pendente":
            raise HTTPException(
                status_code=403,
                detail="Seu cadastro está aguardando aprovação do administrador. Você receberá um e-mail quando for aprovado.",
            )
        raise HTTPException(status_code=403, detail="Acesso negado. Entre em contato com o administrador.")

    return _build_response(dict(row))


# ---------------------------------------------------------------------------
# Cadastro público + confirmação de e-mail por código
# ---------------------------------------------------------------------------

CODIGO_VALIDADE_MIN = 15
CODIGO_MAX_TENTATIVAS = 5
CODIGO_ESPERA_REENVIO_S = 60


def _hash_codigo(usuario_id, codigo: str) -> str:
    import hashlib
    return hashlib.sha256(f"{usuario_id}:{codigo}:{SECRET_KEY}".encode()).hexdigest()


def _chave_troca(usuario_id, novo_email: str) -> str:
    """Prende o código de troca de e-mail ao endereço pedido: não serve para confirmar outro."""
    return f"{usuario_id}:troca:{novo_email}"


async def _enviar_codigo(pool, usuario_id, nome: str, email: str, troca: bool = False) -> tuple[bool, str]:
    """Gera um código novo (invalida o anterior) e envia por e-mail.
    troca=True: é o pedido de quem já tem conta para passar a entrar com este endereço."""
    import asyncio
    from html import escape
    from app.services.email import enviar_email, moldura
    codigo = f"{secrets.randbelow(1_000_000):06d}"
    await pool.execute(
        """INSERT INTO email_codigos (usuario_id, codigo_hash, expira_em, tentativas, enviado_em)
           VALUES ($1, $2, NOW() + make_interval(mins => $3), 0, NOW())
           ON CONFLICT (usuario_id) DO UPDATE SET codigo_hash = EXCLUDED.codigo_hash,
             expira_em = EXCLUDED.expira_em, tentativas = 0, enviado_em = NOW()""",
        usuario_id, _hash_codigo(_chave_troca(usuario_id, email) if troca else usuario_id, codigo), CODIGO_VALIDADE_MIN,
    )
    primeiro = escape((nome or "").strip().split(" ")[0] or "olá")
    motivo, ignore = (("trocar o e-mail da sua conta", "pediu a troca") if troca
                      else ("confirmar seu e-mail", "se cadastrou"))
    html = moldura(
        "Seu código de confirmação",
        f"""<p>Olá, {primeiro}! Use o código abaixo para {motivo} no TEGO AprovaIA:</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#c73b82;text-align:center;margin:20px 0">{codigo}</p>
        <p>Ele vale por {CODIGO_VALIDADE_MIN} minutos. Se não foi você quem {ignore}, ignore esta mensagem.</p>""",
    )
    return await asyncio.to_thread(enviar_email, email, f"{codigo} é o seu código do TEGO AprovaIA", html)


def _avisar_admin_novo_cadastro(nome: str, email: str, role: str) -> None:
    import threading
    from app.services.email import enviar_email, moldura
    papel = {"aluno": "Aluno", "professor": "Profissional", "mentor": "Mentor"}.get(role, role)
    html = moldura(
        "Novo cadastro aguardando aprovação",
        f"""<p><b>Nome:</b> {nome}<br><b>E-mail:</b> {email} (confirmado)<br><b>Perfil:</b> {papel}</p>
        <p><a href="{FRONTEND_URL}/admin" style="background:#c73b82;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
        Abrir o painel Admin</a></p>""",
    )
    threading.Thread(target=enviar_email, args=(NOTIFY_EMAIL, f"[TEGO AprovaIA] Novo cadastro: {nome}", html),
                     daemon=True).start()


@router.post("/register")
async def register(req: RegisterReq):
    """Cadastro público — cria o usuário pendente e envia um código de confirmação por e-mail."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    email_norm = req.email.lower().strip()
    if "@" not in email_norm or "." not in email_norm.split("@")[-1]:
        raise HTTPException(status_code=400, detail="E-mail inválido")
    if len(req.senha or "") < 6:
        raise HTTPException(status_code=400, detail="A senha deve ter pelo menos 6 caracteres.")
    if req.role not in ("aluno", "professor", "mentor"):
        raise HTTPException(status_code=400, detail="Perfil inválido")
    if len((req.nome or "").strip()) < 2 or len(req.nome) > 200 or len(email_norm) > 254:
        raise HTTPException(status_code=400, detail="Informe o seu nome completo e um e-mail válido.")
    if len(req.senha) > 200:
        raise HTTPException(status_code=400, detail="Senha longa demais.")

    existe = await pool.fetchrow(
        "SELECT id, nome, email_confirmado, cadastro_status FROM usuarios WHERE email = $1", email_norm)
    if existe:
        if not existe["email_confirmado"]:
            # cadastro iniciado e não confirmado: reenvia o código em vez de travar a pessoa
            enviado, _ = await _enviar_codigo(pool, existe["id"], existe["nome"], email_norm)
            return {"ok": True, "precisa_confirmar": True, "email": email_norm, "enviado": enviado,
                    "message": "Este e-mail já tinha um cadastro esperando confirmação. Enviamos um código novo."}
        raise HTTPException(status_code=409, detail="E-mail já cadastrado")

    h = pwd_ctx.hash(req.senha)
    row = await pool.fetchrow(
        """INSERT INTO usuarios (nome, email, senha_hash, role, ativo, cadastro_status, email_confirmado)
           VALUES ($1, $2, $3, $4, false, 'pendente', false) RETURNING id""",
        req.nome.strip(), email_norm, h, req.role,
    )
    enviado, detalhe = await _enviar_codigo(pool, row["id"], req.nome, email_norm)
    if not enviado:
        logger.error("Código de confirmação não enviado para %s: %s", email_norm, detalhe)
    return {
        "ok": True, "precisa_confirmar": True, "email": email_norm, "enviado": enviado,
        "message": ("Enviamos um código de 6 números para o seu e-mail. Digite-o para confirmar o cadastro."
                    if enviado else
                    "Cadastro criado, mas não conseguimos enviar o código agora. Toque em 'Reenviar código' em instantes."),
    }


class ConfirmarEmailReq(BaseModel):
    email: str
    codigo: str


@router.post("/confirmar-email")
async def confirmar_email(req: ConfirmarEmailReq):
    import hmac
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    email_norm = req.email.lower().strip()
    codigo = "".join(ch for ch in (req.codigo or "") if ch.isdigit())
    u = await pool.fetchrow(
        "SELECT id, nome, role, email_confirmado, ativo FROM usuarios WHERE email = $1", email_norm)
    if not u:
        raise HTTPException(status_code=400, detail="Código incorreto.")
    if u["email_confirmado"]:
        return {"ok": True, "ja_confirmado": True, "aprovado": u["ativo"],
                "message": "Este e-mail já está confirmado."}
    c = await pool.fetchrow(
        "SELECT codigo_hash, expira_em, tentativas, expira_em < NOW() AS expirado FROM email_codigos WHERE usuario_id = $1",
        u["id"])
    if not c:
        raise HTTPException(status_code=400, detail="Peça um novo código.")
    if c["tentativas"] >= CODIGO_MAX_TENTATIVAS:
        raise HTTPException(status_code=429, detail="Muitas tentativas. Toque em 'Reenviar código' para receber um novo.")
    if c["expirado"]:
        raise HTTPException(status_code=400, detail="Este código expirou. Toque em 'Reenviar código'.")
    if len(codigo) != 6 or not hmac.compare_digest(c["codigo_hash"], _hash_codigo(u["id"], codigo)):
        await pool.execute("UPDATE email_codigos SET tentativas = tentativas + 1 WHERE usuario_id = $1", u["id"])
        restam = CODIGO_MAX_TENTATIVAS - c["tentativas"] - 1
        raise HTTPException(status_code=400,
                            detail=f"Código incorreto. {restam} tentativa{'s' if restam != 1 else ''} restante{'s' if restam != 1 else ''}."
                            if restam > 0 else "Código incorreto. Peça um novo código.")
    await pool.execute("UPDATE usuarios SET email_confirmado = true, updated_at = NOW() WHERE id = $1", u["id"])
    await pool.execute("DELETE FROM email_codigos WHERE usuario_id = $1", u["id"])
    if not u["ativo"]:
        _avisar_admin_novo_cadastro(u["nome"], email_norm, u["role"])
    return {"ok": True, "aprovado": u["ativo"],
            "message": "E-mail confirmado! Agora é só aguardar a aprovação do administrador — avisaremos por e-mail."}


class ReenviarCodigoReq(BaseModel):
    email: str


@router.post("/reenviar-codigo")
async def reenviar_codigo(req: ReenviarCodigoReq):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    email_norm = req.email.lower().strip()
    resposta = {"ok": True, "message": "Se houver um cadastro aguardando confirmação, enviamos um novo código."}
    u = await pool.fetchrow("SELECT id, nome, email_confirmado FROM usuarios WHERE email = $1", email_norm)
    if not u or u["email_confirmado"]:
        return resposta          # não revela se o e-mail existe
    espera = await pool.fetchval(
        "SELECT EXTRACT(EPOCH FROM (enviado_em + make_interval(secs => $2) - NOW()))::int FROM email_codigos WHERE usuario_id = $1",
        u["id"], CODIGO_ESPERA_REENVIO_S)
    if espera and espera > 0:
        raise HTTPException(status_code=429, detail=f"Aguarde {espera} segundos para pedir outro código.")
    enviado, _ = await _enviar_codigo(pool, u["id"], u["nome"], email_norm)
    if not enviado:
        raise HTTPException(status_code=502, detail="Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.")
    return {**resposta, "enviado": True}


@router.post("/token")
async def login_form(form: OAuth2PasswordRequestForm = Depends()):
    ch_email = f"e:{form.username.lower().strip()}"
    if _falhas_recentes(ch_email) >= 8:
        raise HTTPException(status_code=429, detail="Muitas tentativas de login. Aguarde 15 minutos e tente de novo.")
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, senha_hash, ativo, email_confirmado FROM usuarios WHERE email = $1",
        form.username.lower().strip(),
    )
    if not row or not pwd_ctx.verify(form.password, row["senha_hash"]):
        _registrar_falha(ch_email)
        raise HTTPException(status_code=401, detail="Credenciais incorretas")
    if not row["ativo"] or not row["email_confirmado"]:
        raise HTTPException(status_code=401, detail="Credenciais incorretas")
    _FALHAS.pop(ch_email, None)

    data = _build_response(dict(row))
    return {"access_token": data["access_token"], "token_type": "bearer"}


@router.get("/me")
async def me(usuario=Depends(get_usuario_atual)):
    return usuario


# ---------------------------------------------------------------------------
# WebAuthn — Face ID / impressão digital
# ---------------------------------------------------------------------------

RP_ID     = os.getenv("WEBAUTHN_RP_ID", "aprovatego.com.br")
RP_NAME   = os.getenv("WEBAUTHN_RP_NAME", "TEGO AprovaIA")
WA_ORIGIN = os.getenv("WEBAUTHN_ORIGIN", "https://aprovatego.com.br")
WA_TTL    = 90  # segundos

# A biometria fica presa ao endereço em que foi cadastrada. O endereço antigo continua
# aceito para quem já tinha Face ID lá; o frontend informa o endereço em X-App-Host.
WA_SITES = {
    RP_ID: WA_ORIGIN,
    "aprovatego.com.br": "https://aprovatego.com.br",
    "pepmh2.vercel.app": "https://pepmh2.vercel.app",
}


def _wa_site(request: Request) -> tuple[str, str]:
    """(rp_id, origin) do endereço usado; host fora da lista cai no oficial."""
    host = (request.headers.get("x-app-host") or "").split(":")[0].strip().lower()
    return (host, WA_SITES[host]) if host in WA_SITES else (RP_ID, WA_ORIGIN)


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
async def webauthn_register_options(request: Request, usuario=Depends(get_usuario_atual)):
    _require_webauthn()
    rp_id, origin = _wa_site(request)
    user_id = str(usuario["id"])
    options = webauthn.generate_registration_options(
        rp_id=rp_id,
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
async def webauthn_register(body: dict, request: Request, usuario=Depends(get_usuario_atual)):
    _require_webauthn()
    rp_id, origin = _wa_site(request)
    user_id = str(usuario["id"])
    challenge = _pop_challenge(f"reg:{user_id}")
    if not challenge:
        raise HTTPException(status_code=400, detail="Desafio expirado — tente novamente")

    try:
        # webauthn 2.x: o parser aceita o JSON da credencial direto (parse_raw era da API antiga)
        cred = {k: v for k, v in body.items() if k != "deviceName"}
        verification = webauthn.verify_registration_response(
            credential=cred,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origin,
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
async def webauthn_login_options(request: Request):
    _require_webauthn()
    rp_id, origin = _wa_site(request)
    options = webauthn.generate_authentication_options(
        rp_id=rp_id,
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
async def webauthn_login(body: dict, request: Request):
    _require_webauthn()
    rp_id, origin = _wa_site(request)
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
               u.id as usuario_id, u.nome, u.email, u.role, u.ativo, u.senha_hash
        FROM webauthn_credentials wc
        JOIN usuarios u ON u.id = wc.usuario_id
        WHERE wc.credential_id = $1 AND u.ativo = true
        """,
        cred_id,
    )
    if not row:
        raise HTTPException(status_code=401, detail="Credencial biométrica não encontrada")

    try:
        cred = {k: v for k, v in body.items() if k not in ("deviceName", "email")}
        verification = webauthn.verify_authentication_response(
            credential=cred,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origin,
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

    token = token_de({**dict(row), "id": row["usuario_id"]})
    return {
        "access_token": token,
        "token_type": "bearer",
        "id": str(row["usuario_id"]),
        "nome": row["nome"],
        "email": row["email"],
        "role": row["role"],
    }
