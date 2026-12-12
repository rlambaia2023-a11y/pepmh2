import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.db import get_pool

router = APIRouter()
logger = logging.getLogger(__name__)

SALA_PRINCIPAL = "MentoriaTEGO-Principal-2026"


class CriarSalaReq(BaseModel):
    nome: str = Field(default="Sala de Mentoria", min_length=1, max_length=120)
    max_participantes: int = Field(default=12, ge=2, le=100)


@router.get("/sala-principal")
async def sala_principal():
    return {
        "sala_id": SALA_PRINCIPAL,
        "url": f"https://meet.jit.si/{SALA_PRINCIPAL}",
        "nome": "Sala Principal — MENTORIA TEGO",
        "max_participantes": 12,
    }


@router.post("/criar-sala")
async def criar_sala(req: CriarSalaReq, usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ("admin", "professor", "mentor"):
        raise HTTPException(status_code=403, detail="Apenas professores e mentores podem criar salas")

    room_id = f"MentoriaTEGO-{uuid.uuid4().hex[:8].upper()}"
    pool = await get_pool()
    sala_id_db = None

    if pool:
        try:
            row = await pool.fetchrow(
                """INSERT INTO salas_mentoria (nome, jitsi_room_id, criada_por, max_participantes)
                   VALUES ($1, $2, $3, $4) RETURNING id""",
                req.nome, room_id, str(usuario["id"]), req.max_participantes,
            )
            sala_id_db = str(row["id"])
        except Exception as exc:
            logger.warning("Erro ao salvar sala: %s", exc)

    return {
        "sala_id": room_id,
        "db_id": sala_id_db,
        "url": f"https://meet.jit.si/{room_id}",
        "nome": req.nome,
        "criada_por": usuario["nome"],
        "max_participantes": req.max_participantes,
    }


@router.get("/salas")
async def listar_salas(usuario=Depends(get_usuario_atual)):
    pool = await get_pool()
    salas = []
    if pool:
        # Admin vê todas; os demais veem as salas que criaram e as dos mentores das suas turmas
        filtro = "" if usuario["role"] == "admin" else """
               AND (s.criada_por = $1 OR s.criada_por IN (
                    SELECT d.usuario_id FROM turma_membros d
                    JOIN turma_membros eu ON eu.turma_id = d.turma_id
                    WHERE eu.usuario_id = $1 AND d.papel = 'docente'))"""
        args = [] if usuario["role"] == "admin" else [usuario["id"]]
        rows = await pool.fetch(
            f"""SELECT s.id, s.nome, s.jitsi_room_id, s.max_participantes, s.ativa, s.created_at,
                      u.nome AS criada_por_nome
               FROM salas_mentoria s
               LEFT JOIN usuarios u ON u.id = s.criada_por
               WHERE s.ativa = true {filtro}
               ORDER BY s.created_at DESC
               LIMIT 30""", *args
        )
        salas = [dict(r) for r in rows]

    # Sempre inclui a sala principal
    principal = {
        "id": None,
        "nome": "Sala Principal — MENTORIA TEGO",
        "jitsi_room_id": SALA_PRINCIPAL,
        "url": f"https://meet.jit.si/{SALA_PRINCIPAL}",
        "max_participantes": 12,
        "ativa": True,
        "principal": True,
    }
    return [principal] + [
        {**s, "url": f"https://meet.jit.si/{s['jitsi_room_id']}", "principal": False}
        for s in salas
    ]
