from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from app.services.teleconsulta import (
    criar_sessao,
    url_sala_paciente,
    gerar_mensagem_link,
    PROVIDER,
)

router = APIRouter()


# ── CRIAR SESSÃO ──────────────────────────────────────────────────────────────

class CriarSessaoReq(BaseModel):
    medico_id: str
    paciente_id: str
    nome_medico: str
    nome_pac: str
    agendada_para: Optional[str] = None   # ISO datetime


@router.post("/criar")
async def criar_nova_sessao(req: CriarSessaoReq):
    dt = datetime.fromisoformat(req.agendada_para) if req.agendada_para else None
    sessao = await criar_sessao(
        medico_id=req.medico_id,
        paciente_id=req.paciente_id,
        nome_medico=req.nome_medico,
        nome_pac=req.nome_pac,
        agendada_para=dt,
    )
    link_pac = url_sala_paciente("", sessao["link_token"])
    return {
        **sessao,
        "link_paciente": link_pac,
        "provider_ativo": PROVIDER,
    }


# ── LINK DA PACIENTE ──────────────────────────────────────────────────────────

class LinkReq(BaseModel):
    link_token: str
    nome_pac: str
    nome_medico: str
    data_hora: str


@router.post("/link/mensagem")
async def gerar_mensagem_de_link(req: LinkReq):
    link = url_sala_paciente("", req.link_token)
    dt = datetime.fromisoformat(req.data_hora)
    msg = gerar_mensagem_link(req.nome_pac, req.nome_medico, dt, link)
    return {"mensagem": msg, "link": link}


# ── SALA DE ESPERA — PACIENTE ENTRA ───────────────────────────────────────────

class EntrarEsperaReq(BaseModel):
    link_token: str
    nome_pac: str
    motivo_queixa: Optional[str] = None
    device_info: Optional[str] = None


@router.post("/espera/entrar")
async def entrar_sala_espera(req: EntrarEsperaReq):
    # Em produção: valida token no BD, registra entrada
    return {
        "status": "aguardando",
        "mensagem": "Você está na sala de espera. O médico será notificado.",
        "link_token": req.link_token,
    }


# ── MÉDICO ADMITE PACIENTE ────────────────────────────────────────────────────

class AdmitirReq(BaseModel):
    teleconsulta_id: str
    paciente_id: str


@router.post("/espera/admitir")
async def admitir_paciente(req: AdmitirReq):
    return {
        "status": "admitida",
        "mensagem": "Paciente admitida. Iniciando conexão...",
    }


# ── ATUALIZAR STATUS ──────────────────────────────────────────────────────────

class StatusReq(BaseModel):
    teleconsulta_id: str
    novo_status: str    # 'sala_aberta' | 'em_andamento' | 'encerrada' | ...
    notas_durante: Optional[str] = None


@router.post("/status")
async def atualizar_status(req: StatusReq):
    statuses_validos = [
        "agendada", "sala_aberta", "paciente_aguarda",
        "em_andamento", "encerrada", "cancelada", "falha_tecnica",
    ]
    if req.novo_status not in statuses_validos:
        raise HTTPException(400, f"Status inválido. Válidos: {statuses_validos}")
    return {
        "teleconsulta_id": req.teleconsulta_id,
        "status": req.novo_status,
        "atualizado_em": datetime.now().isoformat(),
    }


# ── NOTAS DURANTE A CONSULTA ──────────────────────────────────────────────────

class NotasReq(BaseModel):
    teleconsulta_id: str
    notas: str


@router.post("/notas")
async def salvar_notas(req: NotasReq):
    return {
        "teleconsulta_id": req.teleconsulta_id,
        "notas_salvas": True,
        "caracteres": len(req.notas),
    }


# ── VERIFICAR PROVIDER ────────────────────────────────────────────────────────

@router.get("/provider")
async def info_provider():
    return {
        "provider": PROVIDER,
        "descricao": {
            "jitsi": "Jitsi Meet — gratuito, pode ser self-hosted",
            "daily": "Daily.co — WebRTC gerenciado, requer API key",
            "webrtc_local": "WebRTC peer-to-peer local (beta)",
        }.get(PROVIDER, "desconhecido"),
        "configurado": True,
    }
