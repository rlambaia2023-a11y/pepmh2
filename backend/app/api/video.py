import logging
import uuid
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from typing import Optional
from pydantic import BaseModel, Field
from app.services.link_video import normalizar_link_meet

from app.api.auth import get_usuario_atual
from app.services.db import get_pool

router = APIRouter()
logger = logging.getLogger(__name__)

SALA_PRINCIPAL = "MentoriaTEGO-Principal-2026"
# Link do Google Meet da conta do sistema (Railway: MEET_LINK_PRINCIPAL). Vazio = Sala Principal no Jitsi.
import os as _os


_JITSI_PRINCIPAL = f"https://meet.jit.si/{SALA_PRINCIPAL}"


async def _meet_principal() -> str | None:
    """Link do Meet da Sala Principal: o salvo pelo admin no sistema; senão a variável do Railway."""
    pool = await get_pool()
    if pool:
        try:
            row = await pool.fetchrow("SELECT valor FROM config_sistema WHERE chave = 'meet_sala_principal'")
            if row is not None:
                return row["valor"] or None   # salvo vazio = admin escolheu só Jitsi
        except Exception:
            pass
    try:
        return normalizar_link_meet(_os.getenv("MEET_LINK_PRINCIPAL", ""))
    except Exception:
        return None


def _principal(meet: str | None) -> dict:
    return {
        "id": None, "sala_id": SALA_PRINCIPAL, "jitsi_room_id": SALA_PRINCIPAL,
        "nome": "Sala Principal — MENTORIA TEGO", "max_participantes": 12, "ativa": True, "principal": True,
        "url": meet or _JITSI_PRINCIPAL, "url_meet": meet, "url_jitsi": _JITSI_PRINCIPAL,
        "provedor": "google_meet" if meet else "jitsi",
    }


class CriarSalaReq(BaseModel):
    nome: str = Field(default="Sala de Mentoria", min_length=1, max_length=120)
    max_participantes: int = Field(default=12, ge=2, le=100)
    link_meet: Optional[str] = Field(default=None, max_length=300)


@router.get("/sala-principal")
async def sala_principal(usuario=Depends(get_usuario_atual)):
    return _principal(await _meet_principal())


class LinkPrincipalReq(BaseModel):
    link_meet: Optional[str] = Field(default=None, max_length=300)


@router.patch("/sala-principal/link")
async def trocar_link_principal(req: LinkPrincipalReq, usuario=Depends(get_usuario_atual)):
    """Admin define (ou apaga, ficando só Jitsi) o Google Meet da Sala Principal."""
    if usuario["role"] != "admin":
        raise HTTPException(403, "Só o administrador muda a Sala Principal.")
    link = normalizar_link_meet(req.link_meet)
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    await pool.execute(
        """INSERT INTO config_sistema (chave, valor, atualizado_em) VALUES ('meet_sala_principal', $1, NOW())
           ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = NOW()""", link or "")
    return _principal(link)


@router.post("/criar-sala")
async def criar_sala(req: CriarSalaReq, usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ("admin", "professor", "mentor"):
        raise HTTPException(status_code=403, detail="Apenas professores e mentores podem criar salas")

    link_meet = normalizar_link_meet(req.link_meet)
    room_id = f"MentoriaTEGO-{uuid.uuid4().hex[:8].upper()}"
    pool = await get_pool()
    sala_id_db = None

    if pool:
        try:
            row = await pool.fetchrow(
                """INSERT INTO salas_mentoria (nome, jitsi_room_id, criada_por, max_participantes, link_externo)
                   VALUES ($1, $2, $3, $4, $5) RETURNING id""",
                req.nome, room_id, str(usuario["id"]), req.max_participantes, link_meet,
            )
            sala_id_db = str(row["id"])
        except Exception as exc:
            logger.warning("Erro ao salvar sala: %s", exc)

    return {
        "sala_id": room_id,
        "db_id": sala_id_db,
        "jitsi_room_id": room_id,
        "url": link_meet or f"https://meet.jit.si/{room_id}",
        "url_meet": link_meet, "url_jitsi": f"https://meet.jit.si/{room_id}",
        "provedor": "google_meet" if link_meet else "jitsi",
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
            f"""SELECT s.id, s.nome, s.jitsi_room_id, s.link_externo, s.max_participantes, s.ativa, s.created_at,
                      u.nome AS criada_por_nome
               FROM salas_mentoria s
               LEFT JOIN usuarios u ON u.id = s.criada_por
               WHERE s.ativa = true {filtro}
               ORDER BY s.created_at DESC
               LIMIT 30""", *args
        )
        salas = [dict(r) for r in rows]

    # Sempre inclui a sala principal; toda sala oferece Jitsi, e Meet quando houver link
    return [_principal(await _meet_principal())] + [
        {**s, "url": s.get("link_externo") or f"https://meet.jit.si/{s['jitsi_room_id']}",
         "url_meet": s.get("link_externo"), "url_jitsi": f"https://meet.jit.si/{s['jitsi_room_id']}",
         "provedor": "google_meet" if s.get("link_externo") else "jitsi", "principal": False}
        for s in salas
    ]


class LinkSalaReq(BaseModel):
    link_meet: Optional[str] = Field(default=None, max_length=300)


@router.patch("/salas/{sala_id}/link")
async def trocar_link_sala(sala_id: UUID, req: LinkSalaReq, usuario=Depends(get_usuario_atual)):
    """Quem criou a sala (ou o admin) coloca ou tira o link do Google Meet."""
    link = normalizar_link_meet(req.link_meet)
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    row = await pool.fetchrow("SELECT criada_por, jitsi_room_id FROM salas_mentoria WHERE id = $1", sala_id)
    if not row:
        raise HTTPException(404, "Sala não encontrada")
    if usuario["role"] != "admin" and str(row["criada_por"]) != str(usuario["id"]):
        raise HTTPException(403, "Só quem criou a sala pode mudar o link.")
    await pool.execute("UPDATE salas_mentoria SET link_externo = $2 WHERE id = $1", sala_id, link)
    jitsi = f"https://meet.jit.si/{row['jitsi_room_id']}"
    return {"url": link or jitsi, "url_meet": link, "url_jitsi": jitsi, "provedor": "google_meet" if link else "jitsi"}


@router.get("/link-padrao")
async def link_padrao(usuario=Depends(get_usuario_atual)):
    """Link do Google Meet padrão, para já preencher os formulários dos docentes."""
    if usuario["role"] not in ("admin", "professor", "mentor"):
        return {"link_meet": None}
    return {"link_meet": await _meet_principal()}
