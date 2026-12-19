"""
Serviço de Teleconsulta TEGO AprovaIA
Suporta dois providers:
  - Jitsi (self-hosted ou meet.jit.si) — padrão, sem custo
  - Daily.co — WebRTC gerenciado, requer DAILY_API_KEY no .env

LGPD: nenhuma gravação sem consentimento explícito.
Links expiram em 24h por padrão.
"""
import hashlib
import hmac
import json
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.services.datas import data_br, hora_br


JITSI_BASE = os.getenv("JITSI_URL", "https://meet.jit.si")
JITSI_JWT_SECRET = os.getenv("JITSI_JWT_SECRET", "")  # vazio = sem auth (meet.jit.si público)
JITSI_APP_ID = os.getenv("JITSI_APP_ID", "pepmh2")

DAILY_API_KEY = os.getenv("DAILY_API_KEY", "")
DAILY_DOMAIN = os.getenv("DAILY_DOMAIN", "")  # ex: pepmh2.daily.co

PROVIDER = os.getenv("TC_PROVIDER", "jitsi")  # 'jitsi' | 'daily'

LINK_EXPIRACAO_HORAS = int(os.getenv("TC_LINK_EXPIRACAO_HORAS", "24"))


# ─────────────────────────────────────────
# GERAÇÃO DE SALA
# ─────────────────────────────────────────

def gerar_sala_id(medico_id: str, paciente_id: str, ts: Optional[float] = None) -> str:
    """Gera ID de sala determinístico mas não-óbvio."""
    ts = ts or time.time()
    raw = f"{medico_id}-{paciente_id}-{int(ts)}"
    return "pepmh2-" + hashlib.sha256(raw.encode()).hexdigest()[:16]


def gerar_link_token() -> str:
    return str(uuid.uuid4()).replace("-", "")


def link_expiracao() -> datetime:
    return datetime.now(timezone.utc) + timedelta(hours=LINK_EXPIRACAO_HORAS)


# ─────────────────────────────────────────
# PROVIDER: JITSI
# ─────────────────────────────────────────

def _jitsi_url(sala_id: str) -> str:
    return f"{JITSI_BASE}/{sala_id}"


def _jitsi_jwt(sala_id: str, is_moderador: bool, nome: str, exp_seg: int = 7200) -> Optional[str]:
    """Gera JWT para Jitsi com autenticação (opcional, só se JITSI_JWT_SECRET definido)."""
    if not JITSI_JWT_SECRET:
        return None  # meet.jit.si público sem auth

    import base64

    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "iss": JITSI_APP_ID,
        "sub": JITSI_BASE.replace("https://", "").replace("http://", ""),
        "aud": JITSI_APP_ID,
        "room": sala_id,
        "exp": int(time.time()) + exp_seg,
        "context": {
            "user": {"name": nome},
            "features": {"livestreaming": False, "recording": False},
        },
        "moderator": is_moderador,
    }

    def b64(d: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()

    msg = f"{b64(header)}.{b64(payload)}"
    sig = hmac.new(JITSI_JWT_SECRET.encode(), msg.encode(), hashlib.sha256).digest()
    token = msg + "." + base64.urlsafe_b64encode(sig).rstrip(b"=").decode()
    return token


def criar_sala_jitsi(sala_id: str, nome_medico: str, nome_pac: str) -> dict:
    base_url = _jitsi_url(sala_id)
    jwt_med = _jitsi_jwt(sala_id, True,  nome_medico)
    jwt_pac = _jitsi_jwt(sala_id, False, nome_pac)

    url_med = f"{base_url}?jwt={jwt_med}#userInfo.displayName=\"{nome_medico}\"" if jwt_med else base_url
    url_pac = f"{base_url}?jwt={jwt_pac}#userInfo.displayName=\"{nome_pac}\"" if jwt_pac else base_url

    return {
        "provider": "jitsi",
        "sala_id": sala_id,
        "sala_url_medico": url_med,
        "sala_url_pac": url_pac,
        "token_medico": jwt_med,
        "token_pac": jwt_pac,
    }


# ─────────────────────────────────────────
# PROVIDER: DAILY.CO
# ─────────────────────────────────────────

async def criar_sala_daily(sala_id: str) -> dict:
    """Cria sala via Daily.co REST API."""
    if not DAILY_API_KEY:
        raise ValueError("DAILY_API_KEY não configurado")

    import httpx

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            "https://api.daily.co/v1/rooms",
            headers={"Authorization": f"Bearer {DAILY_API_KEY}"},
            json={
                "name": sala_id,
                "properties": {
                    "exp": int(time.time()) + 7200,
                    "enable_screenshare": True,
                    "enable_chat": True,
                    "start_video_off": False,
                    "start_audio_off": False,
                    "max_participants": 2,
                },
            },
        )
        sala = resp.json()

    # Tokens de acesso
    async with httpx.AsyncClient() as client:
        resp_med = await client.post(
            "https://api.daily.co/v1/meeting-tokens",
            headers={"Authorization": f"Bearer {DAILY_API_KEY}"},
            json={"properties": {"room_name": sala_id, "is_owner": True, "exp": int(time.time()) + 7200}},
        )
        resp_pac = await client.post(
            "https://api.daily.co/v1/meeting-tokens",
            headers={"Authorization": f"Bearer {DAILY_API_KEY}"},
            json={"properties": {"room_name": sala_id, "is_owner": False, "exp": int(time.time()) + 7200}},
        )

    token_med = resp_med.json().get("token", "")
    token_pac = resp_pac.json().get("token", "")
    base_url   = sala.get("url", f"https://{DAILY_DOMAIN}/{sala_id}")

    return {
        "provider": "daily",
        "sala_id": sala_id,
        "sala_url_medico": f"{base_url}?t={token_med}",
        "sala_url_pac":    f"{base_url}?t={token_pac}",
        "token_medico":    token_med,
        "token_pac":       token_pac,
    }


# ─────────────────────────────────────────
# DISPATCHER
# ─────────────────────────────────────────

async def criar_sessao(
    medico_id: str,
    paciente_id: str,
    nome_medico: str,
    nome_pac: str,
    agendada_para: Optional[datetime] = None,
) -> dict:
    sala_id = gerar_sala_id(medico_id, paciente_id)
    link_token = gerar_link_token()
    expira_em = link_expiracao()

    if PROVIDER == "daily" and DAILY_API_KEY:
        sala = await criar_sala_daily(sala_id)
    else:
        sala = criar_sala_jitsi(sala_id, nome_medico, nome_pac)

    return {
        **sala,
        "link_token":     link_token,
        "link_expira_em": expira_em.isoformat(),
        "agendada_para":  agendada_para.isoformat() if agendada_para else None,
        "medico_id":      medico_id,
        "paciente_id":    paciente_id,
    }


def url_sala_paciente(base_url: str, link_token: str) -> str:
    """URL que a paciente recebe — passa pelo waiting room do TEGO AprovaIA."""
    frontend = os.getenv("FRONTEND_URL", "http://localhost:3000")
    return f"{frontend}/teleconsulta/sala/{link_token}"


def gerar_mensagem_link(nome_pac: str, nome_medico: str, dt: datetime, link: str) -> str:
    return (
        f"Olá, {nome_pac}! 👋\n\n"
        f"Sua teleconsulta com Dra./Dr. {nome_medico} está confirmada.\n\n"
        f"📅 {data_br(dt)} às {hora_br(dt)}\n"
        f"🔗 Acesse pelo link:\n{link}\n\n"
        f"O link é válido por {LINK_EXPIRACAO_HORAS} horas.\n"
        f"Acesse de um local tranquilo com boa internet.\n\n"
        f"TEGO AprovaIA — Use seu tempo a seu favor\nMHCuidar"
    )
