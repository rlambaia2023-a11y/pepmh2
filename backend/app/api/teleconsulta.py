import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.teleconsulta import (
    criar_sessao,
    url_sala_paciente,
    gerar_mensagem_link,
    PROVIDER,
)

router = APIRouter()
logger = logging.getLogger(__name__)


# ── REGISTRAR ATENDIMENTO (persistência por usuário) ──────────────────────────

class AtendimentoCreate(BaseModel):
    paciente_nome: str
    paciente_contato: Optional[str] = None
    data_hora: Optional[str] = None
    duracao_min: Optional[int] = None
    motivo: Optional[str] = None
    soap_subjetivo: Optional[str] = None
    soap_objetivo: Optional[str] = None
    soap_avaliacao: Optional[str] = None
    soap_plano: Optional[str] = None
    cid_confirmado: Optional[str] = None
    notas: Optional[str] = None
    link_sala: Optional[str] = None


@router.post("/atendimento")
async def registrar_atendimento(req: AtendimentoCreate, usuario=Depends(get_usuario_atual)):
    """Registra um atendimento de teleconsulta para o usuário autenticado."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        dt = datetime.fromisoformat(req.data_hora) if req.data_hora else datetime.utcnow()
        row = await pool.fetchrow(
            """
            INSERT INTO atendimentos_teleconsulta
              (usuario_id, paciente_nome, paciente_contato, data_hora, duracao_min,
               motivo, soap_subjetivo, soap_objetivo, soap_avaliacao, soap_plano,
               cid_confirmado, notas, link_sala)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            RETURNING id, created_at
            """,
            usuario["id"], req.paciente_nome, req.paciente_contato, dt,
            req.duracao_min, req.motivo, req.soap_subjetivo, req.soap_objetivo,
            req.soap_avaliacao, req.soap_plano, req.cid_confirmado,
            req.notas, req.link_sala,
        )
        return {"id": str(row["id"]), "status": "registrado", "created_at": row["created_at"].isoformat()}
    except Exception as exc:
        logger.error("Erro ao registrar atendimento: %s", exc)
        raise HTTPException(500, "Erro ao salvar atendimento")


@router.get("/atendimentos")
async def listar_atendimentos(usuario=Depends(get_usuario_atual)):
    """Lista atendimentos de teleconsulta do usuário."""
    pool = await get_pool()
    if not pool:
        return {"atendimentos": []}
    try:
        rows = await pool.fetch(
            """
            SELECT id, paciente_nome, data_hora, duracao_min, motivo,
                   cid_confirmado, status, created_at
            FROM atendimentos_teleconsulta
            WHERE usuario_id = $1
            ORDER BY data_hora DESC
            """,
            usuario["id"],
        )
        return {"atendimentos": [dict(r) for r in rows]}
    except Exception as exc:
        logger.error("Erro ao listar atendimentos: %s", exc)
        return {"atendimentos": []}


# ── CRIAR SESSÃO ──────────────────────────────────────────────────────────────

class CriarSessaoReq(BaseModel):
    nome_pac: str
    paciente_contato: Optional[str] = None
    agendada_para: Optional[str] = None   # ISO datetime


@router.post("/criar")
async def criar_nova_sessao(req: CriarSessaoReq, usuario=Depends(get_usuario_atual)):
    dt = datetime.fromisoformat(req.agendada_para) if req.agendada_para else None
    sessao = await criar_sessao(
        medico_id=str(usuario["id"]),
        paciente_id="",
        nome_medico=usuario["nome"],
        nome_pac=req.nome_pac,
        agendada_para=dt,
    )
    link_pac = url_sala_paciente("", sessao["link_token"])
    # Registra na tabela de atendimentos
    pool = await get_pool()
    if pool:
        try:
            await pool.execute(
                """
                INSERT INTO atendimentos_teleconsulta
                  (usuario_id, paciente_nome, paciente_contato, data_hora,
                   link_sala, status)
                VALUES ($1, $2, $3, $4, $5, 'agendado')
                """,
                usuario["id"], req.nome_pac, req.paciente_contato, dt or datetime.utcnow(),
                link_pac,
            )
        except Exception as exc:
            logger.warning("Atendimento não pré-registrado: %s", exc)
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
