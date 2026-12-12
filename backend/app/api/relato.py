"""
Relato Clínico — registro e gestão de relatos por usuário.
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.medgemma import gerar_resposta

logger = logging.getLogger(__name__)
router = APIRouter()

SYSTEM_RELATO = (
    "Você é um especialista em Ginecologia e Obstetrícia treinando médicos para o TEGO. "
    "Analise relatos clínicos com rigor acadêmico, seguindo diretrizes FEBRASGO."
)


class RelatoCreate(BaseModel):
    titulo: str
    apresentacao: str
    historia: Optional[str] = None
    exame_fisico: Optional[str] = None
    exames_comp: Optional[str] = None
    discussao: Optional[str] = None
    diagnostico: Optional[str] = None
    conduta: Optional[str] = None
    conclusao: Optional[str] = None
    area_id: Optional[int] = None
    topico: Optional[str] = None
    tags: Optional[list[str]] = None
    status: str = "rascunho"


class RelatoUpdate(BaseModel):
    titulo: Optional[str] = None
    historia: Optional[str] = None
    exame_fisico: Optional[str] = None
    exames_comp: Optional[str] = None
    discussao: Optional[str] = None
    diagnostico: Optional[str] = None
    conduta: Optional[str] = None
    conclusao: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[list[str]] = None


@router.get("/")
async def listar_relatos(usuario=Depends(get_usuario_atual)):
    pool = await get_pool()
    if not pool:
        return {"relatos": []}
    try:
        rows = await pool.fetch(
            """
            SELECT id, titulo, apresentacao, diagnostico, area_id,
                   topico, tags, status, created_at, updated_at
            FROM relatos_clinicos
            WHERE usuario_id = $1
            ORDER BY updated_at DESC
            """,
            usuario["id"],
        )
        return {"relatos": [dict(r) for r in rows]}
    except Exception as exc:
        logger.error("Erro ao listar relatos: %s", exc)
        raise HTTPException(500, "Erro ao buscar relatos")


STATUS_RELATO = {"rascunho", "publicado", "arquivado"}


@router.post("/")
async def criar_relato(req: RelatoCreate, usuario=Depends(get_usuario_atual)):
    if req.status not in STATUS_RELATO:
        raise HTTPException(400, f"Status inválido. Use: {sorted(STATUS_RELATO)}")
    if not req.titulo.strip() or not req.apresentacao.strip():
        raise HTTPException(400, "Título e apresentação são obrigatórios.")
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        row = await pool.fetchrow(
            """
            INSERT INTO relatos_clinicos
              (usuario_id, titulo, apresentacao, historia, exame_fisico,
               exames_comp, discussao, diagnostico, conduta, conclusao,
               area_id, topico, tags, status)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            RETURNING id, created_at
            """,
            usuario["id"], req.titulo, req.apresentacao, req.historia,
            req.exame_fisico, req.exames_comp, req.discussao,
            req.diagnostico, req.conduta, req.conclusao,
            req.area_id, req.topico, req.tags, req.status,
        )
        return {"id": str(row["id"]), "status": "criado", "created_at": row["created_at"].isoformat()}
    except Exception as exc:
        logger.error("Erro ao criar relato: %s", exc)
        raise HTTPException(500, "Erro ao salvar relato")


async def _relato_do_usuario(pool, relato_id: str, usuario):
    try:
        row = await pool.fetchrow(
            "SELECT * FROM relatos_clinicos WHERE id = $1::uuid AND usuario_id = $2", relato_id, usuario["id"])
    except Exception:
        row = None
    if not row:
        raise HTTPException(404, "Relato não encontrado")
    return row


@router.get("/{relato_id}")
async def buscar_relato(relato_id: str, usuario=Depends(get_usuario_atual)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        row = await _relato_do_usuario(pool, relato_id, usuario)
        return dict(row)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao buscar relato: %s", exc)
        raise HTTPException(500, "Erro interno")


@router.patch("/{relato_id}")
async def atualizar_relato(relato_id: str, req: RelatoUpdate, usuario=Depends(get_usuario_atual)):
    if req.status is not None and req.status not in STATUS_RELATO:
        raise HTTPException(400, f"Status inválido. Use: {sorted(STATUS_RELATO)}")
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        # verifica propriedade
        await _relato_do_usuario(pool, relato_id, usuario)
        updates = {k: v for k, v in req.model_dump().items() if v is not None}
        if not updates:
            return {"status": "sem alterações"}
        updates["updated_at"] = "NOW()"
        sets = []
        vals = [relato_id]
        for i, (k, v) in enumerate(updates.items()):
            if k == "updated_at":
                sets.append("updated_at = NOW()")
            else:
                sets.append(f"{k} = ${i+2}")
                vals.append(v)
        await pool.execute(
            f"UPDATE relatos_clinicos SET {', '.join(sets)} WHERE id = $1::uuid",
            *vals,
        )
        return {"status": "atualizado"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao atualizar relato: %s", exc)
        raise HTTPException(500, "Erro ao atualizar")


@router.post("/{relato_id}/analisar")
async def analisar_relato(relato_id: str, usuario=Depends(get_usuario_atual)):
    """Solicita análise da IA para o relato clínico."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        row = await _relato_do_usuario(pool, relato_id, usuario)
        relato = dict(row)
        prompt = (
            f"Analise o seguinte relato clínico de forma didática para preparação TEGO:\n\n"
            f"**Título:** {relato['titulo']}\n"
            f"**Apresentação:** {relato['apresentacao']}\n"
            f"**História:** {relato.get('historia', '')}\n"
            f"**Exame físico:** {relato.get('exame_fisico', '')}\n"
            f"**Exames:** {relato.get('exames_comp', '')}\n"
            f"**Discussão:** {relato.get('discussao', '')}\n"
            f"**Diagnóstico:** {relato.get('diagnostico', '')}\n"
            f"**Conduta:** {relato.get('conduta', '')}\n\n"
            "Avalie: raciocínio clínico, pontos fortes, lacunas, correlação com diretrizes FEBRASGO."
        )
        analise, fonte = await gerar_resposta(prompt, SYSTEM_RELATO)
        if fonte == "unavailable":
            # não apaga a análise anterior com a mensagem de erro
            raise HTTPException(503, "O serviço de IA está fora do ar agora. Tente de novo em alguns minutos.")
        # Salva análise
        await pool.execute(
            "UPDATE relatos_clinicos SET analise_ia = $1, updated_at = NOW() WHERE id = $2::uuid",
            analise, relato_id,
        )
        return {"analise_ia": analise, "fonte": fonte}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao analisar relato: %s", exc)
        raise HTTPException(500, "Erro ao analisar relato")


@router.delete("/{relato_id}")
async def deletar_relato(relato_id: str, usuario=Depends(get_usuario_atual)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        try:
            result = await pool.execute(
                "DELETE FROM relatos_clinicos WHERE id = $1::uuid AND usuario_id = $2",
                relato_id, usuario["id"],
            )
        except Exception:
            result = "DELETE 0"
        if result == "DELETE 0":
            raise HTTPException(404, "Relato não encontrado")
        return {"status": "removido"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao deletar relato: %s", exc)
        raise HTTPException(500, "Erro ao remover relato")
