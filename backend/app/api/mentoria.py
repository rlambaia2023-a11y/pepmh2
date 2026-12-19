"""
TEGO AprovaIA — Registro de aulas e assuntos por usuário.
"""
import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.auth import get_usuario_atual
from app.services.db import get_pool

logger = logging.getLogger(__name__)
router = APIRouter()


# ── SCHEMAS ───────────────────────────────────────────────────────────────────

class AulaCreate(BaseModel):
    titulo: str
    assunto: Optional[str] = None
    descricao: Optional[str] = None
    data_aula: str                       # ISO datetime
    duracao_min: int = 60
    status: str = "assistida"            # agendada | assistida | perdida | cancelada
    professor_id: Optional[str] = None
    sala_id: Optional[str] = None
    anotacoes: Optional[str] = None
    arquivos_url: Optional[list[str]] = None
    avaliacao: Optional[int] = None      # 1-5


class AulaUpdate(BaseModel):
    titulo: Optional[str] = None
    assunto: Optional[str] = None
    status: Optional[str] = None
    anotacoes: Optional[str] = None
    avaliacao: Optional[int] = None


# ── ENDPOINTS ─────────────────────────────────────────────────────────────────

@router.get("/aulas")
async def listar_aulas(usuario=Depends(get_usuario_atual)):
    """Lista todas as aulas do usuário autenticado."""
    pool = await get_pool()
    if not pool:
        return {"aulas": []}
    try:
        rows = await pool.fetch(
            """
            SELECT a.id, a.titulo, a.assunto, a.descricao, a.data_aula,
                   a.duracao_min, a.status, a.anotacoes, a.avaliacao,
                   a.arquivos_url, a.created_at,
                   u.nome AS professor_nome
            FROM aulas_mentoria a
            LEFT JOIN usuarios u ON a.professor_id = u.id
            WHERE a.usuario_id = $1
            ORDER BY a.data_aula DESC
            """,
            usuario["id"],
        )
        return {"aulas": [dict(r) for r in rows]}
    except Exception as exc:
        logger.error("Erro ao listar aulas: %s", exc)
        raise HTTPException(500, "Erro ao buscar aulas")


STATUS_AULA = {"agendada", "assistida", "perdida", "cancelada"}


def _validar_aula(status: Optional[str], avaliacao: Optional[int]) -> None:
    if status is not None and status not in STATUS_AULA:
        raise HTTPException(400, f"Status inválido. Use: {sorted(STATUS_AULA)}")
    if avaliacao is not None and not (1 <= avaliacao <= 5):
        raise HTTPException(400, "A avaliação vai de 1 a 5.")


@router.post("/aulas")
async def registrar_aula(req: AulaCreate, usuario=Depends(get_usuario_atual)):
    """Registra uma aula assistida ou agendada para o usuário."""
    _validar_aula(req.status, req.avaliacao)
    if not req.titulo.strip():
        raise HTTPException(400, "Informe o título da aula.")
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        try:
            data = datetime.fromisoformat(req.data_aula.replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(400, "Data da aula inválida.")
        import uuid as _uuid
        ids = []
        for valor in (req.professor_id, req.sala_id):
            valor = (valor or "").strip() or None
            if valor:
                try:
                    _uuid.UUID(valor)
                except ValueError:
                    raise HTTPException(400, "Professor ou sala inválidos.")
            ids.append(valor)
        row = await pool.fetchrow(
            """
            INSERT INTO aulas_mentoria
              (usuario_id, titulo, assunto, descricao, data_aula, duracao_min,
               status, professor_id, sala_id, anotacoes, arquivos_url, avaliacao)
            VALUES ($1, $2, $3, $4, $5, $6, $7,
                    $8::uuid, $9::uuid, $10, $11, $12)
            RETURNING id, created_at
            """,
            usuario["id"], req.titulo, req.assunto, req.descricao,
            data, req.duracao_min, req.status,
            ids[0], ids[1],
            req.anotacoes, req.arquivos_url, req.avaliacao,
        )
        return {"id": str(row["id"]), "status": "registrado", "created_at": row["created_at"].isoformat()}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao registrar aula: %s", exc)
        raise HTTPException(500, "Erro ao salvar aula")


@router.patch("/aulas/{aula_id}")
async def atualizar_aula(aula_id: str, req: AulaUpdate, usuario=Depends(get_usuario_atual)):
    """Atualiza dados de uma aula do usuário."""
    _validar_aula(req.status, req.avaliacao)
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        # verifica propriedade
        try:
            row = await pool.fetchrow(
                "SELECT id FROM aulas_mentoria WHERE id = $1::uuid AND usuario_id = $2",
                aula_id, usuario["id"],
            )
        except Exception:
            row = None
        if not row:
            raise HTTPException(404, "Aula não encontrada")
        updates = {k: v for k, v in req.model_dump().items() if v is not None}
        if not updates:
            return {"status": "sem alterações"}
        sets = ", ".join(f"{k} = ${i+2}" for i, k in enumerate(updates))
        vals = list(updates.values())
        await pool.execute(
            f"UPDATE aulas_mentoria SET {sets} WHERE id = $1::uuid",
            aula_id, *vals,
        )
        return {"status": "atualizado"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao atualizar aula: %s", exc)
        raise HTTPException(500, "Erro ao atualizar aula")


@router.delete("/aulas/{aula_id}")
async def deletar_aula(aula_id: str, usuario=Depends(get_usuario_atual)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        try:
            result = await pool.execute(
                "DELETE FROM aulas_mentoria WHERE id = $1::uuid AND usuario_id = $2",
                aula_id, usuario["id"],
            )
        except Exception:
            result = "DELETE 0"
        if result == "DELETE 0":
            raise HTTPException(404, "Aula não encontrada")
        return {"status": "removido"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao deletar aula: %s", exc)
        raise HTTPException(500, "Erro ao remover aula")


@router.get("/assuntos")
async def listar_assuntos():
    """Lista assuntos disponíveis na mentoria."""
    pool = await get_pool()
    if not pool:
        return {"assuntos": []}
    try:
        rows = await pool.fetch(
            "SELECT id, titulo, descricao, area_id, ordem FROM mentoria_assuntos WHERE ativo = true ORDER BY ordem, titulo"
        )
        return {"assuntos": [dict(r) for r in rows]}
    except Exception as exc:
        logger.warning("Tabela mentoria_assuntos não encontrada: %s", exc)
        return {"assuntos": []}


@router.get("/stats")
async def stats_mentoria(usuario=Depends(get_usuario_atual)):
    """Retorna estatísticas de participação na mentoria."""
    pool = await get_pool()
    if not pool:
        return {"total": 0, "assistidas": 0, "agendadas": 0}
    try:
        row = await pool.fetchrow(
            """
            SELECT
              COUNT(*) FILTER (WHERE status IN ('assistida')) AS assistidas,
              COUNT(*) FILTER (WHERE status = 'agendada')     AS agendadas,
              COUNT(*) FILTER (WHERE status = 'perdida')      AS perdidas,
              COUNT(*)                                         AS total,
              ROUND(AVG(avaliacao), 1)                         AS avaliacao_media
            FROM aulas_mentoria
            WHERE usuario_id = $1
            """,
            usuario["id"],
        )
        return dict(row) if row else {"total": 0}
    except Exception as exc:
        logger.error("Erro ao buscar stats mentoria: %s", exc)
        return {"total": 0}
