"""
TEGO AprovaIA — Histórico do aluno, do professor e do mentor.

GET  /api/historico/me                      histórico de quem está logado (todos os perfis)
GET  /api/historico/alunos                  lista de alunos com indicadores (professor/mentor/admin)
GET  /api/historico/alunos/{id}             histórico completo de um aluno (professor/mentor/admin)
GET  /api/historico/alunos/{id}/anotacoes   anotações de acompanhamento
POST /api/historico/alunos/{id}/anotacoes   nova anotação do professor/mentor
POST /api/historico/presenca                registra entrada numa sala de mentoria
PATCH /api/historico/preferencias           data da prova (contagem regressiva)
DELETE /api/historico/simulados/{id}        apaga um simulado (master: qualquer um; professor/mentor: os seus
                                            e os dos alunos das suas turmas)
"""
import json
import logging
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.historico import (
    ROLES_DOCENTES, lista_alunos, pode_ver_aluno, registrar_atividade, resumo_usuario,
)

logger = logging.getLogger(__name__)
router = APIRouter()


async def _pool_ou_503():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


def _exigir_docente(usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ROLES_DOCENTES:
        raise HTTPException(403, "Acesso restrito a professores, mentores e administradores")
    return usuario


@router.get("/me")
async def meu_historico(usuario=Depends(get_usuario_atual)):
    pool = await _pool_ou_503()
    dados = await resumo_usuario(pool, usuario["id"], usuario["role"])
    return {"usuario": {"id": str(usuario["id"]), "nome": usuario["nome"], "role": usuario["role"]}, **dados}


@router.get("/alunos")
async def alunos(turma_id: Optional[str] = None, usuario=Depends(_exigir_docente)):
    pool = await _pool_ou_503()
    try:
        return {"alunos": await lista_alunos(pool, usuario, turma_id)}
    except Exception as exc:
        if turma_id and "uuid" in str(exc).lower():
            raise HTTPException(404, "Turma não encontrada")
        raise


async def _aluno_ou_404(pool, aluno_id: str, viewer: Optional[dict] = None):
    try:
        row = await pool.fetchrow(
            "SELECT id, nome, email, role, created_at FROM usuarios WHERE id = $1::uuid", aluno_id
        )
    except Exception:
        row = None
    if not row:
        raise HTTPException(404, "Aluno não encontrado")
    if viewer is not None and not await pode_ver_aluno(pool, viewer, row["id"]):
        raise HTTPException(403, "Este aluno não está em nenhuma das suas turmas.")
    return row


@router.get("/alunos/{aluno_id}")
async def historico_aluno(aluno_id: str, usuario=Depends(_exigir_docente)):
    pool = await _pool_ou_503()
    aluno = await _aluno_ou_404(pool, aluno_id, usuario)
    dados = await resumo_usuario(pool, aluno["id"], "aluno")
    anot = await _listar_anotacoes(pool, aluno["id"])
    return {
        "usuario": {"id": str(aluno["id"]), "nome": aluno["nome"], "email": aluno["email"],
                    "role": aluno["role"], "desde": aluno["created_at"].isoformat()},
        **dados, "anotacoes": anot,
    }


async def _listar_anotacoes(pool, aluno_id):
    rows = await pool.fetch(
        """SELECT m.id, m.texto, m.created_at, u.nome AS autor_nome, u.role AS autor_role
           FROM mentoria_anotacoes m LEFT JOIN usuarios u ON u.id = m.autor_id
           WHERE m.aluno_id = $1 ORDER BY m.created_at DESC LIMIT 100""",
        aluno_id,
    )
    return [{"id": str(r["id"]), "texto": r["texto"], "created_at": r["created_at"].isoformat(),
             "autor_nome": r["autor_nome"], "autor_role": r["autor_role"]} for r in rows]


@router.get("/alunos/{aluno_id}/anotacoes")
async def anotacoes(aluno_id: str, usuario=Depends(_exigir_docente)):
    pool = await _pool_ou_503()
    aluno = await _aluno_ou_404(pool, aluno_id, usuario)
    return {"anotacoes": await _listar_anotacoes(pool, aluno["id"])}


class AnotacaoReq(BaseModel):
    texto: str = Field(min_length=1, max_length=4000)


@router.post("/alunos/{aluno_id}/anotacoes")
async def nova_anotacao(aluno_id: str, req: AnotacaoReq, usuario=Depends(_exigir_docente)):
    pool = await _pool_ou_503()
    aluno = await _aluno_ou_404(pool, aluno_id, usuario)
    row = await pool.fetchrow(
        "INSERT INTO mentoria_anotacoes (aluno_id, autor_id, texto) VALUES ($1, $2, $3) RETURNING id, created_at",
        aluno["id"], usuario["id"], req.texto.strip(),
    )
    await registrar_atividade(pool, usuario["id"], "anotacao_mentor",
                              titulo=f"Anotação sobre {aluno['nome']}", detalhe={"aluno_id": str(aluno["id"])})
    return {"id": str(row["id"]), "created_at": row["created_at"].isoformat()}


class PresencaReq(BaseModel):
    jitsi_room_id: str = Field(min_length=1, max_length=200)
    nome: Optional[str] = None


@router.post("/presenca")
async def registrar_presenca(req: PresencaReq, usuario=Depends(get_usuario_atual)):
    """Chamado quando alguém entra numa sala de mentoria. Ignora repetição em 30 min."""
    pool = await _pool_ou_503()
    sala = await pool.fetchrow(
        "SELECT id, nome, criada_por FROM salas_mentoria WHERE jitsi_room_id = $1", req.jitsi_room_id
    )
    sala_id = sala["id"] if sala else None
    titulo = (sala["nome"] if sala else None) or req.nome or "Sala de mentoria"
    professor_id = sala["criada_por"] if sala else None

    recente = await pool.fetchval(
        """SELECT id FROM aulas_mentoria WHERE usuario_id = $1 AND titulo = $2
             AND (sala_id IS NOT DISTINCT FROM $3) AND data_aula > NOW() - INTERVAL '30 minutes'""",
        usuario["id"], titulo, sala_id,
    )
    if recente:
        return {"id": str(recente), "status": "ja_registrado"}

    row = await pool.fetchrow(
        """INSERT INTO aulas_mentoria (usuario_id, sala_id, professor_id, titulo, assunto, data_aula, status)
           VALUES ($1, $2, $3, $4, $5, NOW(), 'assistida') RETURNING id""",
        usuario["id"], sala_id, professor_id, titulo, req.jitsi_room_id,
    )
    await registrar_atividade(pool, usuario["id"], "sala_entrada", titulo=titulo,
                              detalhe={"jitsi_room_id": req.jitsi_room_id})
    return {"id": str(row["id"]), "status": "registrado"}


class PreferenciasReq(BaseModel):
    data_prova: Optional[str] = None   # YYYY-MM-DD; vazio/null remove


@router.patch("/preferencias")
async def salvar_preferencias(req: PreferenciasReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool_ou_503()
    valor = (req.data_prova or "").strip() or None
    if valor:
        try:
            date.fromisoformat(valor)
        except ValueError:
            raise HTTPException(400, "Data inválida. Use o formato AAAA-MM-DD.")
    await pool.execute(
        """INSERT INTO banco_aluno (usuario_id, preferencias) VALUES ($1, $2::jsonb)
           ON CONFLICT (usuario_id) DO UPDATE
             SET preferencias = COALESCE(banco_aluno.preferencias, '{}'::jsonb) || $2::jsonb,
                 updated_at = NOW()""",
        usuario["id"], json.dumps({"data_prova": valor}),
    )
    return {"ok": True, "data_prova": valor}


@router.delete("/simulados/{simulado_id}")
async def apagar_simulado(simulado_id: str, usuario=Depends(_exigir_docente)):
    """Apaga o simulado com respostas e itens (cascade) e desfaz o que ele somou no histórico."""
    pool = await _pool_ou_503()
    try:
        s = await pool.fetchrow(
            "SELECT id, usuario_id, status, total_acertos, total_questoes FROM tego_simulados_v2 WHERE id = $1::uuid",
            simulado_id)
    except Exception:
        s = None
    if not s:
        raise HTTPException(404, "Simulado não encontrado")
    dono = s["usuario_id"]
    if str(dono) != str(usuario["id"]) and not await pode_ver_aluno(pool, usuario, dono):
        raise HTTPException(403, "Você só pode apagar os seus simulados e os dos alunos das suas turmas.")
    from app.services.simulado import cancelar_preparo
    cancelar_preparo(str(s["id"]))
    async with pool.acquire() as con:
        async with con.transaction():
            if s["status"] == "concluido":
                # o que o simulado somou ao concluir (completo e avulso usam total_questoes/total_acertos)
                total, acertos = s["total_questoes"] or 0, s["total_acertos"] or 0
                await con.execute(
                    """UPDATE banco_aluno SET tego_sessoes = GREATEST(tego_sessoes - 1, 0),
                              tego_acertos = GREATEST(tego_acertos - $2, 0),
                              tego_total = GREATEST(tego_total - $3, 0), updated_at = NOW()
                       WHERE usuario_id = $1""", dono, acertos or 0, total or 0)
            await con.execute(
                "DELETE FROM atividades_usuario WHERE usuario_id = $1 AND tipo = 'simulado' AND detalhe->>'simulado_id' = $2",
                dono, str(s["id"]))
            await con.execute("DELETE FROM tego_respostas_v2 WHERE simulado_id = $1", s["id"])
            await con.execute("DELETE FROM tego_simulados_v2 WHERE id = $1", s["id"])
    logger.info("Simulado %s apagado por %s (%s)", s["id"], usuario["id"], usuario["role"])
    return {"ok": True}
