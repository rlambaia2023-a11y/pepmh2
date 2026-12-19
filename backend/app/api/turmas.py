"""
Turmas com código de convite — /api/turmas

GET    /                         turmas do usuário (admin: todas)
POST   /                         cria turma (professor/mentor/admin) e devolve o código
POST   /entrar                   entra numa turma pelo código (aluno vira aluno; docente vira co-mentor)
GET    /{id}                     detalhes + membros (docente da turma ou admin)
PATCH  /{id}                     renomeia, ativa/desativa ou gera novo código
DELETE /{id}/membros/{uid}       remove membro (docente da turma ou admin; aluno pode sair sozinho)
"""
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.historico import ROLES_DOCENTES

router = APIRouter()
ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"   # sem 0/O e 1/I para não confundir


def _codigo() -> str:
    return "".join(secrets.choice(ALFABETO) for _ in range(6))


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


async def _turma(pool, turma_id: str):
    try:
        t = await pool.fetchrow("SELECT * FROM turmas WHERE id = $1::uuid", turma_id)
    except Exception:
        t = None
    if not t:
        raise HTTPException(404, "Turma não encontrada")
    return t


async def _eh_docente_da_turma(pool, usuario, turma_id) -> bool:
    if usuario["role"] == "admin":
        return True
    if usuario["role"] not in ROLES_DOCENTES:      # virou aluno depois de ser mentor: não vê membros nem e-mails
        return False
    return bool(await pool.fetchval(
        "SELECT 1 FROM turma_membros WHERE turma_id=$1 AND usuario_id=$2 AND papel='docente'", turma_id, usuario["id"]))


def _saida(t, membros=None, extra=None):
    d = {"id": str(t["id"]), "nome": t["nome"], "codigo": t["codigo"], "ativa": t["ativa"],
         "created_at": t["created_at"].isoformat()}
    if extra:
        d.update(extra)
    if membros is not None:
        d["membros"] = membros
    return d


@router.get("/")
async def listar(usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    filtro = "" if usuario["role"] == "admin" else "WHERE t.id IN (SELECT turma_id FROM turma_membros WHERE usuario_id = $1)"
    args = [] if usuario["role"] == "admin" else [usuario["id"]]
    rows = await pool.fetch(
        f"""SELECT t.*, u.nome AS criador,
                   COUNT(m.usuario_id) FILTER (WHERE m.papel='aluno')   AS alunos,
                   COUNT(m.usuario_id) FILTER (WHERE m.papel='docente') AS docentes,
                   MAX(CASE WHEN m.usuario_id = {"$1" if args else "NULL::uuid"} THEN m.papel END) AS meu_papel
            FROM turmas t LEFT JOIN turma_membros m ON m.turma_id = t.id
            LEFT JOIN usuarios u ON u.id = t.criada_por
            {filtro} GROUP BY t.id, u.nome ORDER BY t.created_at DESC""", *args)
    out = []
    for r in rows:
        e_docente = usuario["role"] == "admin" or r["meu_papel"] == "docente"
        item = _saida(r, extra={"alunos": r["alunos"], "docentes": r["docentes"], "criador": r["criador"],
                                "meu_papel": r["meu_papel"] or ("admin" if usuario["role"] == "admin" else None)})
        if not e_docente:
            item.pop("codigo")     # aluno não precisa redistribuir o código
        out.append(item)
    return {"turmas": out}


class CriarReq(BaseModel):
    nome: str = Field(min_length=2, max_length=120)


@router.post("/")
async def criar(req: CriarReq, usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ROLES_DOCENTES:
        raise HTTPException(403, "Só professores, mentores e administradores criam turmas.")
    pool = await _pool()
    for _ in range(5):
        try:
            t = await pool.fetchrow(
                "INSERT INTO turmas (nome, codigo, criada_por) VALUES ($1, $2, $3) RETURNING *",
                req.nome.strip(), _codigo(), usuario["id"])
            break
        except Exception as exc:
            if "unique" not in str(exc).lower():
                raise
    else:
        raise HTTPException(500, "Não foi possível gerar um código. Tente de novo.")
    await pool.execute(
        "INSERT INTO turma_membros (turma_id, usuario_id, papel) VALUES ($1, $2, 'docente') ON CONFLICT DO NOTHING",
        t["id"], usuario["id"])
    return _saida(t)


class EntrarReq(BaseModel):
    codigo: str = Field(min_length=4, max_length=12)


@router.post("/entrar")
async def entrar(req: EntrarReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    t = await pool.fetchrow("SELECT * FROM turmas WHERE codigo = $1", req.codigo.strip().upper())
    if not t or not t["ativa"]:
        raise HTTPException(404, "Código não encontrado ou turma desativada. Confira com o seu mentor.")
    papel = "docente" if usuario["role"] in ROLES_DOCENTES else "aluno"
    await pool.execute(
        "INSERT INTO turma_membros (turma_id, usuario_id, papel) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        t["id"], usuario["id"], papel)
    return {"ok": True, "turma": {"id": str(t["id"]), "nome": t["nome"]}, "papel": papel}


@router.get("/{turma_id}")
async def detalhe(turma_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    t = await _turma(pool, turma_id)
    if not await _eh_docente_da_turma(pool, usuario, t["id"]):
        raise HTTPException(403, "Só os mentores da turma veem os membros.")
    membros = await pool.fetch(
        """SELECT u.id, u.nome, u.email, u.role, m.papel, m.entrou_em
           FROM turma_membros m JOIN usuarios u ON u.id = m.usuario_id
           WHERE m.turma_id = $1 ORDER BY m.papel DESC, u.nome""", t["id"])
    return _saida(t, membros=[{"id": str(m["id"]), "nome": m["nome"], "email": m["email"], "role": m["role"],
                               "papel": m["papel"], "entrou_em": m["entrou_em"].isoformat()} for m in membros])


class AtualizarReq(BaseModel):
    nome: Optional[str] = Field(default=None, min_length=2, max_length=120)
    ativa: Optional[bool] = None
    novo_codigo: bool = False


@router.patch("/{turma_id}")
async def atualizar(turma_id: str, req: AtualizarReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    t = await _turma(pool, turma_id)
    if not await _eh_docente_da_turma(pool, usuario, t["id"]):
        raise HTTPException(403, "Só os mentores da turma podem alterá-la.")
    if req.nome is not None:
        await pool.execute("UPDATE turmas SET nome=$2 WHERE id=$1", t["id"], req.nome.strip())
    if req.ativa is not None:
        await pool.execute("UPDATE turmas SET ativa=$2 WHERE id=$1", t["id"], req.ativa)
    if req.novo_codigo:
        for _ in range(5):
            try:
                await pool.execute("UPDATE turmas SET codigo=$2 WHERE id=$1", t["id"], _codigo())
                break
            except Exception as exc:
                if "unique" not in str(exc).lower():
                    raise
    return _saida(await _turma(pool, turma_id))


@router.delete("/{turma_id}/membros/{usuario_id}")
async def remover(turma_id: str, usuario_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    t = await _turma(pool, turma_id)
    sozinho = str(usuario["id"]) == usuario_id
    if not sozinho and not await _eh_docente_da_turma(pool, usuario, t["id"]):
        raise HTTPException(403, "Só os mentores da turma podem remover membros.")
    try:
        r = await pool.execute("DELETE FROM turma_membros WHERE turma_id=$1 AND usuario_id=$2::uuid", t["id"], usuario_id)
    except Exception:
        raise HTTPException(404, "Membro não encontrado")
    if r == "DELETE 0":
        raise HTTPException(404, "Membro não encontrado")
    return {"ok": True}
