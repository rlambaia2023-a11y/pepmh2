import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime, time, timedelta

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.agenda import (
    TIPOS_CONSULTA,
    gerar_slots_dia,
    proxima_consulta_prenatal,
    gerar_retornos_prenatal,
    gerar_mensagem_lembrete,
    contar_disponibilidade,
)

router = APIRouter()
logger = logging.getLogger(__name__)


# ── TIPOS DE CONSULTA ─────────────────────────────────────────────────────────

@router.get("/tipos")
async def listar_tipos():
    return [{"id": k, **v} for k, v in TIPOS_CONSULTA.items()]


# ── SLOTS DISPONÍVEIS ─────────────────────────────────────────────────────────

class SlotsReq(BaseModel):
    data: str                           # YYYY-MM-DD
    hora_inicio: str = "08:00"
    hora_fim:    str = "18:00"
    intervalo_min: int = 20
    consultas_ocupadas: list[dict] = []
    bloqueios: list[dict] = []


@router.post("/slots")
async def slots_disponiveis(req: SlotsReq):
    data = date.fromisoformat(req.data)
    hi = time.fromisoformat(req.hora_inicio)
    hf = time.fromisoformat(req.hora_fim)

    slots = gerar_slots_dia(
        data=data,
        hora_inicio=hi,
        hora_fim=hf,
        intervalo_min=req.intervalo_min,
        consultas_ocupadas=req.consultas_ocupadas,
        bloqueios=req.bloqueios,
    )

    return {
        "data": req.data,
        "slots": [
            {
                "inicio": s.inicio.strftime("%H:%M"),
                "fim":    s.fim.strftime("%H:%M"),
                "disponivel": s.disponivel,
            }
            for s in slots
        ],
        "resumo": contar_disponibilidade(slots),
    }


# ── PRÓXIMO RETORNO PRÉ-NATAL ─────────────────────────────────────────────────

class RetornoPreNatalReq(BaseModel):
    ig_semanas: int
    ig_dias: int = 0


@router.post("/retorno-prenatal")
async def calcular_retorno_prenatal(req: RetornoPreNatalReq):
    return proxima_consulta_prenatal(req.ig_semanas, req.ig_dias)


# ── GERAR TODOS OS RETORNOS DA GESTAÇÃO ───────────────────────────────────────

class RetornosGestacaoReq(BaseModel):
    data_consulta_atual: str    # YYYY-MM-DD
    dum: str                    # YYYY-MM-DD
    ig_atual_semanas: int
    data_parto_prevista: str    # YYYY-MM-DD


@router.post("/retornos-gestacao")
async def gerar_todos_retornos(req: RetornosGestacaoReq):
    retornos = gerar_retornos_prenatal(
        data_primeira_consulta=date.fromisoformat(req.data_consulta_atual),
        dum=date.fromisoformat(req.dum),
        ig_atual_semanas=req.ig_atual_semanas,
        data_parto_prevista=date.fromisoformat(req.data_parto_prevista),
    )
    return {"retornos": retornos, "total": len(retornos)}


# ── CRIAR CONSULTA ────────────────────────────────────────────────────────────

class CriarConsultaReq(BaseModel):
    paciente_id: str
    tipo: str
    data_hora: str              # ISO datetime
    duracao_min: Optional[int] = None
    motivo: Optional[str] = None
    ig_prevista: Optional[str] = None
    gestacao_id: Optional[str] = None
    origem: str = "medico"


@router.post("/consulta")
async def criar_consulta(req: CriarConsultaReq, usuario=Depends(get_usuario_atual)):
    if req.tipo not in TIPOS_CONSULTA:
        raise HTTPException(400, f"Tipo inválido. Válidos: {list(TIPOS_CONSULTA)}")
    duracao = req.duracao_min or TIPOS_CONSULTA[req.tipo]["duracao"]
    pool = await get_pool()
    consulta_id = None
    if pool:
        try:
            dt = datetime.fromisoformat(req.data_hora)
            row = await pool.fetchrow(
                """
                INSERT INTO agenda_usuario
                  (usuario_id, titulo, tipo, data_hora, duracao_min,
                   paciente_nome, observacoes)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                RETURNING id
                """,
                usuario["id"],
                req.motivo or req.tipo,
                req.tipo, dt, duracao,
                req.motivo, req.ig_prevista,
            )
            consulta_id = str(row["id"])
        except Exception as exc:
            logger.warning("Consulta não persistida: %s", exc)
    return {
        "status": "agendado",
        "tipo": req.tipo,
        "data_hora": req.data_hora,
        "duracao_min": duracao,
        "cor": TIPOS_CONSULTA[req.tipo]["cor"],
        **({"id": consulta_id} if consulta_id else {}),
    }


@router.get("/minha-agenda")
async def minha_agenda(usuario=Depends(get_usuario_atual)):
    """Lista compromissos do usuário autenticado."""
    pool = await get_pool()
    if not pool:
        return {"eventos": []}
    try:
        rows = await pool.fetch(
            """
            SELECT id, titulo, tipo, data_hora, duracao_min, status,
                   paciente_nome, observacoes, link_sala, created_at
            FROM agenda_usuario
            WHERE usuario_id = $1
            ORDER BY data_hora ASC
            """,
            usuario["id"],
        )
        return {"eventos": [dict(r) for r in rows]}
    except Exception as exc:
        logger.error("Erro ao listar agenda: %s", exc)
        return {"eventos": []}


# ── LEMBRETE ──────────────────────────────────────────────────────────────────

class LembreteReq(BaseModel):
    nome_paciente: str
    nome_medico: str
    data_hora: str
    tipo: str
    ig: Optional[str] = None
    antecedencia: str = "24 horas"


@router.post("/lembrete/mensagem")
async def gerar_lembrete(req: LembreteReq):
    dt = datetime.fromisoformat(req.data_hora)
    msg = gerar_mensagem_lembrete(
        req.nome_paciente, req.nome_medico, dt, req.tipo, req.ig, req.antecedencia
    )
    return {"mensagem": msg, "caracteres": len(msg)}


# ── SEMANA (visão calendário) ─────────────────────────────────────────────────

class SemanaReq(BaseModel):
    data_inicio: str    # YYYY-MM-DD (segunda-feira da semana)
    consultas: list[dict] = []


@router.post("/semana")
async def visao_semana(req: SemanaReq):
    inicio = date.fromisoformat(req.data_inicio)
    dias = []
    for i in range(7):
        d = inicio + timedelta(days=i)
        consultas_do_dia = [
            c for c in req.consultas
            if c.get("data_hora", "").startswith(d.isoformat())
        ]
        dias.append({
            "data": d.isoformat(),
            "dia_semana": ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][i],
            "total_consultas": len(consultas_do_dia),
            "consultas": consultas_do_dia,
        })
    return {"semana": dias}
