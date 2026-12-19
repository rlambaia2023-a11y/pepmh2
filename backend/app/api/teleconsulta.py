import logging
from fastapi import APIRouter, Depends, HTTPException
from uuid import UUID
from pydantic import BaseModel
from app.services.link_video import normalizar_link_meet
from typing import Optional
from datetime import datetime

from app.api.auth import require_clinico
from app.services.db import get_pool
from app.services.pacientes import resolver_paciente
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
    paciente_id: Optional[str] = None     # ficha em pacientes_usuario (opcional)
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
async def registrar_atendimento(req: AtendimentoCreate, usuario=Depends(require_clinico)):
    """Registra um atendimento de teleconsulta para o usuário autenticado."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        dt = datetime.fromisoformat(req.data_hora.replace("Z", "+00:00")) if req.data_hora else datetime.utcnow()
    except ValueError:
        raise HTTPException(400, "Data e hora inválidas.")
    pac_id, pac_nome = await resolver_paciente(pool, usuario["id"], req.paciente_id, req.paciente_nome)
    if not pac_nome:
        raise HTTPException(400, "Informe o nome da paciente.")
    try:
        row = await pool.fetchrow(
            """
            INSERT INTO atendimentos_teleconsulta
              (usuario_id, paciente_nome, paciente_contato, data_hora, duracao_min,
               motivo, soap_subjetivo, soap_objetivo, soap_avaliacao, soap_plano,
               cid_confirmado, notas, link_sala, paciente_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            RETURNING id, created_at
            """,
            usuario["id"], pac_nome, req.paciente_contato, dt,
            req.duracao_min, req.motivo, req.soap_subjetivo, req.soap_objetivo,
            req.soap_avaliacao, req.soap_plano, req.cid_confirmado,
            req.notas, req.link_sala, pac_id,
        )
        return {"id": str(row["id"]), "status": "registrado", "created_at": row["created_at"].isoformat()}
    except Exception as exc:
        logger.error("Erro ao registrar atendimento: %s", exc)
        raise HTTPException(500, "Erro ao salvar atendimento")


@router.get("/atendimentos")
async def listar_atendimentos(usuario=Depends(require_clinico)):
    """Lista atendimentos de teleconsulta do usuário."""
    pool = await get_pool()
    if not pool:
        return {"atendimentos": []}
    try:
        rows = await pool.fetch(
            """
            SELECT id, paciente_id, paciente_nome, paciente_contato, data_hora, duracao_min, motivo,
                   cid_confirmado, status, link_sala, link_token, notas, created_at, link_video
            FROM atendimentos_teleconsulta
            WHERE usuario_id = $1
            ORDER BY data_hora DESC
            LIMIT 200
            """,
            usuario["id"],
        )
        return {"atendimentos": [{**dict(r), "id": str(r["id"]),
                                  "paciente_id": str(r["paciente_id"]) if r["paciente_id"] else None, "data_hora": r["data_hora"].isoformat(),
                                  "created_at": r["created_at"].isoformat()} for r in rows]}
    except Exception as exc:
        logger.error("Erro ao listar atendimentos: %s", exc)
        return {"atendimentos": []}


# ── CRIAR SESSÃO ──────────────────────────────────────────────────────────────

class CriarSessaoReq(BaseModel):
    nome_pac: str = ""
    paciente_id: Optional[str] = None     # ficha em pacientes_usuario (opcional)
    paciente_contato: Optional[str] = None
    agendada_para: Optional[str] = None   # ISO datetime
    link_meet: Optional[str] = None       # link do Google Meet do médico (opcional)


@router.post("/criar")
async def criar_nova_sessao(req: CriarSessaoReq, usuario=Depends(require_clinico)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    pac_id, pac_nome = await resolver_paciente(pool, usuario["id"], req.paciente_id, req.nome_pac)
    if not pac_nome:
        raise HTTPException(400, "Informe o nome da paciente.")
    link_meet = normalizar_link_meet(req.link_meet)
    try:
        dt = datetime.fromisoformat(req.agendada_para.replace("Z", "+00:00")) if req.agendada_para else None
    except ValueError:
        raise HTTPException(400, "Data e hora inválidas.")
    sessao = await criar_sessao(
        medico_id=str(usuario["id"]),
        paciente_id="",
        nome_medico=usuario["nome"],
        nome_pac=pac_nome,
        agendada_para=dt,
    )
    link_pac = url_sala_paciente("", sessao["link_token"])
    # Registra na tabela de atendimentos
    row = await pool.fetchrow(
        """
        INSERT INTO atendimentos_teleconsulta
          (usuario_id, paciente_nome, paciente_contato, data_hora, link_sala, link_token, status, link_video, paciente_id)
        VALUES ($1, $2, $3, $4, $5, $6, 'agendada', $7, $8)
        RETURNING id
        """,
        usuario["id"], pac_nome, req.paciente_contato, dt or datetime.utcnow(),
        link_pac, sessao["link_token"], link_meet, pac_id,
    )
    return {
        **sessao,
        "id": str(row["id"]),
        "link_paciente": link_pac,
        "link_video": link_meet,
        "provider_ativo": "google_meet" if link_meet else PROVIDER,
    }


# ── LINK DA PACIENTE ──────────────────────────────────────────────────────────

class LinkReq(BaseModel):
    link_token: str
    nome_pac: str
    nome_medico: str
    data_hora: str


@router.post("/link/mensagem")
async def gerar_mensagem_de_link(req: LinkReq, usuario=Depends(require_clinico)):
    link = url_sala_paciente("", req.link_token)
    try:
        dt = datetime.fromisoformat(req.data_hora.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(400, "Data e hora inválidas.")
    msg = gerar_mensagem_link(req.nome_pac, req.nome_medico, dt, link)
    return {"mensagem": msg, "link": link}


STATUS_VALIDOS = ["agendada", "sala_aberta", "paciente_aguarda", "em_andamento",
                  "encerrada", "cancelada", "falha_tecnica"]


async def _atendimento_do_medico(pool, ref: str, usuario):
    """Aceita o id do atendimento ou o token do link da sala."""
    try:
        row = await pool.fetchrow(
            "SELECT * FROM atendimentos_teleconsulta WHERE usuario_id = $2 AND (link_token = $1 OR id::text = $1)",
            ref, usuario["id"])
    except Exception:
        row = None
    if not row:
        raise HTTPException(404, "Teleconsulta não encontrada.")
    return row


# ── SALA DE ESPERA — PACIENTE ENTRA (pública: a paciente não tem login) ─────

class EntrarEsperaReq(BaseModel):
    link_token: str
    nome_pac: str
    motivo_queixa: Optional[str] = None
    device_info: Optional[str] = None


@router.post("/espera/entrar")
async def entrar_sala_espera(req: EntrarEsperaReq):
    pool = await get_pool()
    if pool:
        row = await pool.fetchrow(
            "SELECT id, status FROM atendimentos_teleconsulta WHERE link_token = $1", req.link_token)
        if not row:
            raise HTTPException(404, "Link inválido ou expirado. Peça um novo link à clínica.")
        if row["status"] in ("encerrada", "cancelada"):
            raise HTTPException(410, "Esta teleconsulta já foi encerrada.")
        if row["status"] in ("agendada", "sala_aberta"):
            await pool.execute(
                "UPDATE atendimentos_teleconsulta SET status = 'paciente_aguarda', atualizado_em = NOW() WHERE id = $1",
                row["id"])
    return {
        "status": "aguardando",
        "mensagem": "Você está na sala de espera. O médico será notificado.",
        "link_token": req.link_token,
    }


# ── MÉDICO ADMITE PACIENTE ────────────────────────────────────────────────────

class AdmitirReq(BaseModel):
    teleconsulta_id: str
    paciente_id: Optional[str] = None


@router.post("/espera/admitir")
async def admitir_paciente(req: AdmitirReq, usuario=Depends(require_clinico)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    row = await _atendimento_do_medico(pool, req.teleconsulta_id, usuario)
    await pool.execute(
        "UPDATE atendimentos_teleconsulta SET status = 'em_andamento', atualizado_em = NOW() WHERE id = $1", row["id"])
    return {"status": "admitida", "mensagem": "Paciente admitida. Iniciando conexão..."}


# ── ATUALIZAR STATUS ──────────────────────────────────────────────────────────

class StatusReq(BaseModel):
    teleconsulta_id: str
    novo_status: str
    notas_durante: Optional[str] = None


@router.post("/status")
async def atualizar_status(req: StatusReq, usuario=Depends(require_clinico)):
    if req.novo_status not in STATUS_VALIDOS:
        raise HTTPException(400, f"Status inválido. Válidos: {STATUS_VALIDOS}")
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    row = await _atendimento_do_medico(pool, req.teleconsulta_id, usuario)
    await pool.execute(
        """UPDATE atendimentos_teleconsulta SET status = $2, atualizado_em = NOW(),
                  notas = COALESCE($3, notas) WHERE id = $1""",
        row["id"], req.novo_status, req.notas_durante)
    return {"teleconsulta_id": str(row["id"]), "status": req.novo_status, "atualizado_em": datetime.now().isoformat()}


# ── NOTAS DURANTE A CONSULTA ──────────────────────────────────────────────────

class NotasReq(BaseModel):
    teleconsulta_id: str
    notas: str


@router.post("/notas")
async def salvar_notas(req: NotasReq, usuario=Depends(require_clinico)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    row = await _atendimento_do_medico(pool, req.teleconsulta_id, usuario)
    await pool.execute(
        "UPDATE atendimentos_teleconsulta SET notas = $2, atualizado_em = NOW() WHERE id = $1", row["id"], req.notas)
    return {"teleconsulta_id": str(row["id"]), "notas_salvas": True, "caracteres": len(req.notas)}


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


@router.get("/sala-info/{link_token}")
async def sala_info(link_token: str):
    """Público (quem tem o link): diz se a consulta usa Google Meet e qual o link."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    row = await pool.fetchrow(
        "SELECT link_video, status FROM atendimentos_teleconsulta WHERE link_token = $1", link_token[:200])
    if not row:
        raise HTTPException(404, "Link inválido ou expirado.")
    return {"link_video": row["link_video"], "provedor": "google_meet" if row["link_video"] else "jitsi",
            "status": row["status"]}


class LinkVideoReq(BaseModel):
    link_meet: Optional[str] = None


@router.patch("/atendimentos/{atendimento_id}/link")
async def trocar_link_video(atendimento_id: UUID, req: LinkVideoReq, usuario=Depends(require_clinico)):
    link = normalizar_link_meet(req.link_meet)
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    r = await pool.execute("UPDATE atendimentos_teleconsulta SET link_video = $3 WHERE id = $1 AND usuario_id = $2",
                           atendimento_id, usuario["id"], link)
    if r.endswith(" 0"):
        raise HTTPException(404, "Atendimento não encontrado")
    return {"link_video": link}
