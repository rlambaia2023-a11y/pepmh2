"""
Cronograma semanal — /api/cronograma

GET   /atual?semana=YYYY-MM-DD   plano da semana (gera na hora se ainda não existir)
POST  /gerar                     (re)gera o plano com as horas informadas
PATCH /tarefa                    marca/desmarca uma tarefa como concluída
"""
import json
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.cronograma import DIAS, HORAS_PADRAO, NOMES_DIAS, gerar_plano, segunda_da_semana
from app.services.datas import hoje_br
from app.services.db import get_pool
from app.services.historico import resumo_usuario

router = APIRouter()


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


def _semana(param: Optional[str]) -> date:
    if not param:
        return segunda_da_semana(hoje_br())
    try:
        return segunda_da_semana(date.fromisoformat(param))
    except ValueError:
        raise HTTPException(400, "Semana inválida. Use AAAA-MM-DD.")


def _jsonb(v, padrao):
    if v is None:
        return padrao
    return json.loads(v) if isinstance(v, str) else v


def _saida(row, semana: date) -> dict:
    plano = _jsonb(row["plano"], {})
    tarefas = plano.get("tarefas", [])
    feitas = sum(1 for t in tarefas if t.get("concluida"))
    min_tot = sum(t["minutos"] for t in tarefas)
    min_feitos = sum(t["minutos"] for t in tarefas if t.get("concluida"))
    return {
        "semana_inicio": semana.isoformat(), "semana_fim": (semana + timedelta(days=6)).isoformat(),
        "config": _jsonb(row["config"], {}), "resumo": plano.get("resumo", {}), "tarefas": tarefas,
        "progresso": {"tarefas": len(tarefas), "concluidas": feitas,
                      "percentual": round(min_feitos * 100 / min_tot) if min_tot else 0},
        "dias": [{"id": d, "nome": NOMES_DIAS[d], "data": (semana + timedelta(days=i)).isoformat()} for i, d in enumerate(DIAS)],
        "atualizado_em": row["updated_at"].isoformat(),
    }


async def _montar(pool, usuario, semana: date, horas: dict) -> dict:
    h = await resumo_usuario(pool, usuario["id"], "aluno", limite_timeline=1)
    plano = gerar_plano(semana, horas, h["por_area"], h["preferencias"]["dias_ate_prova"],
                        h["flashcards"]["pendentes_hoje"])
    return plano


async def _config_salva(pool, usuario_id) -> dict:
    row = await pool.fetchrow(
        "SELECT config FROM cronogramas WHERE usuario_id = $1 ORDER BY semana_inicio DESC LIMIT 1", usuario_id)
    cfg = _jsonb(row["config"], {}) if row else {}
    return cfg.get("horas") or dict(HORAS_PADRAO)


@router.get("/atual")
async def atual(semana: Optional[str] = None, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    seg = _semana(semana)
    row = await pool.fetchrow("SELECT * FROM cronogramas WHERE usuario_id=$1 AND semana_inicio=$2", usuario["id"], seg)
    if not row:
        horas = await _config_salva(pool, usuario["id"])
        plano = await _montar(pool, usuario, seg, horas)
        row = await pool.fetchrow(
            """INSERT INTO cronogramas (usuario_id, semana_inicio, config, plano) VALUES ($1, $2, $3::jsonb, $4::jsonb)
               ON CONFLICT (usuario_id, semana_inicio) DO UPDATE SET updated_at = cronogramas.updated_at
               RETURNING *""",
            usuario["id"], seg, json.dumps({"horas": horas}), json.dumps(plano))
    return _saida(row, seg)


class GerarReq(BaseModel):
    horas: dict[str, float] = Field(default_factory=lambda: dict(HORAS_PADRAO))
    semana: Optional[str] = None
    manter_concluidas: bool = True


@router.post("/gerar")
async def gerar(req: GerarReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    seg = _semana(req.semana)
    horas = {d: max(0.0, min(14.0, float(req.horas.get(d, 0) or 0))) for d in DIAS}
    plano = await _montar(pool, usuario, seg, horas)
    if req.manter_concluidas:
        antigo = await pool.fetchrow("SELECT plano FROM cronogramas WHERE usuario_id=$1 AND semana_inicio=$2", usuario["id"], seg)
        if antigo:
            feitas = [t for t in _jsonb(antigo["plano"], {}).get("tarefas", []) if t.get("concluida")]
            plano["tarefas"] = feitas + plano["tarefas"]
            plano["tarefas"].sort(key=lambda t: t["data"])
    row = await pool.fetchrow(
        """INSERT INTO cronogramas (usuario_id, semana_inicio, config, plano) VALUES ($1, $2, $3::jsonb, $4::jsonb)
           ON CONFLICT (usuario_id, semana_inicio) DO UPDATE
             SET config = EXCLUDED.config, plano = EXCLUDED.plano, updated_at = NOW()
           RETURNING *""",
        usuario["id"], seg, json.dumps({"horas": horas}), json.dumps(plano))
    return _saida(row, seg)


class TarefaReq(BaseModel):
    tarefa_id: str
    concluida: bool
    semana: Optional[str] = None


@router.patch("/tarefa")
async def marcar(req: TarefaReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    seg = _semana(req.semana)
    async with pool.acquire() as con:
        async with con.transaction():
            row = await con.fetchrow(
                "SELECT * FROM cronogramas WHERE usuario_id=$1 AND semana_inicio=$2 FOR UPDATE", usuario["id"], seg)
            if not row:
                raise HTTPException(404, "Cronograma não encontrado")
            plano = _jsonb(row["plano"], {})
            achou = False
            for t in plano.get("tarefas", []):
                if t["id"] == req.tarefa_id:
                    t["concluida"] = req.concluida
                    achou = True
            if not achou:
                raise HTTPException(404, "Tarefa não encontrada")
            row = await con.fetchrow(
                "UPDATE cronogramas SET plano=$3::jsonb, updated_at=NOW() WHERE usuario_id=$1 AND semana_inicio=$2 RETURNING *",
                usuario["id"], seg, json.dumps(plano))
    return _saida(row, seg)
