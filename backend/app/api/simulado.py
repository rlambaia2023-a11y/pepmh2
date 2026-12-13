"""
Simulado completo TEGO — /api/tego/simulado-completo

POST /iniciar                  cria (ou retoma) o simulado do usuário com 10/20/30/40/60/90/120 questões
GET  /atual                    simulado em andamento, se houver
GET  /{id}                     estado + questões do bloco atual (sem gabarito)
POST /{id}/comecar-bloco       inicia o próximo bloco (o cronômetro roda no servidor)
POST /{id}/responder           salva resposta/marcação de uma questão
POST /{id}/encerrar-bloco      entrega o bloco antes do tempo
GET  /{id}/resultado           nota por área, aprovação e revisão com gabarito comentado
POST /{id}/abandonar           cancela o simulado
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.historico import registrar_atividade
from app.services.simulado import (
    AREAS_GIN, AREAS_OBST, MINUTOS_PADRAO, QUANTIDADES, TOTAL_PADRAO, disparar_preparo,
    minutos_sugeridos, preparo_em_andamento,
)
from app.services.tego import AREAS_TEGO

logger = logging.getLogger(__name__)
router = APIRouter()

ATIVOS = ("preparando", "pronto", "bloco1", "intervalo", "bloco2")
TOLERANCIA = timedelta(seconds=20)   # atraso de rede ao entregar no fim do tempo


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


async def _carregar(pool, simulado_id: str, usuario):
    try:
        s = await pool.fetchrow("SELECT * FROM tego_simulados_v2 WHERE id = $1::uuid AND modo = 'tego_completo'", simulado_id)
    except Exception:
        s = None
    if not s or str(s["usuario_id"]) != str(usuario["id"]):
        raise HTTPException(404, "Simulado não encontrado")
    return s


def _prazo(s, bloco: int) -> Optional[datetime]:
    inicio = s[f"bloco{bloco}_inicio"]
    return inicio + timedelta(minutes=s["minutos_por_bloco"] or MINUTOS_PADRAO) if inicio else None


async def _fechar_se_expirou(pool, s):
    """O cronômetro é do servidor: bloco vencido é entregue sozinho."""
    agora = datetime.now(timezone.utc)
    if s["status"] == "bloco1" and agora > _prazo(s, 1) + TOLERANCIA:
        await pool.execute(
            "UPDATE tego_simulados_v2 SET status='intervalo', bloco1_fim=$2, atualizado_em=NOW() WHERE id=$1",
            s["id"], _prazo(s, 1))
        return await pool.fetchrow("SELECT * FROM tego_simulados_v2 WHERE id=$1", s["id"])
    if s["status"] == "bloco2" and agora > _prazo(s, 2) + TOLERANCIA:
        await _finalizar(pool, s, _prazo(s, 2))
        return await pool.fetchrow("SELECT * FROM tego_simulados_v2 WHERE id=$1", s["id"])
    return s


async def _estado(pool, s, usuario) -> dict:
    s = await _fechar_se_expirou(pool, s)
    if s["status"] == "preparando" and not preparo_em_andamento(str(s["id"])):
        # o servidor reiniciou no meio do preparo: retoma
        if (datetime.now(timezone.utc) - (s["atualizado_em"] or s["created_at"])).total_seconds() > 60:
            disparar_preparo(pool, str(s["id"]), usuario["id"])
    contagem = await pool.fetch(
        """SELECT bloco, COUNT(*) AS total, COUNT(resposta) AS respondidas, COUNT(*) FILTER (WHERE marcada) AS marcadas
           FROM tego_simulado_itens WHERE simulado_id = $1 GROUP BY bloco""", s["id"])
    blocos = {r["bloco"]: {"total": r["total"], "respondidas": r["respondidas"], "marcadas": r["marcadas"]} for r in contagem}
    bloco = 1 if s["status"] == "bloco1" else 2 if s["status"] == "bloco2" else None
    itens = []
    if bloco:
        rows = await pool.fetch(
            """SELECT i.ordem, i.resposta, i.marcada, q.enunciado,
                      q.alternativa_a, q.alternativa_b, q.alternativa_c, q.alternativa_d
               FROM tego_simulado_itens i JOIN tego_questoes q ON q.id = i.questao_id
               WHERE i.simulado_id = $1 AND i.bloco = $2 ORDER BY i.ordem""", s["id"], bloco)
        itens = [{"ordem": r["ordem"], "enunciado": r["enunciado"], "resposta": (r["resposta"] or "").strip() or None,
                  "marcada": r["marcada"],
                  "alternativas": {"A": r["alternativa_a"], "B": r["alternativa_b"],
                                   "C": r["alternativa_c"], "D": r["alternativa_d"]}} for r in rows]
    prazo = _prazo(s, bloco) if bloco else None
    preparo = s["preparo"] or {}
    if isinstance(preparo, str):
        import json
        preparo = json.loads(preparo)
    return {
        "id": str(s["id"]), "status": s["status"], "minutos_por_bloco": s["minutos_por_bloco"],
        "total_questoes": s["total_questoes"], "por_bloco": (s["total_questoes"] or TOTAL_PADRAO) // 2,
        "bloco_atual": bloco, "agora": datetime.now(timezone.utc).isoformat(),
        "prazo": prazo.isoformat() if prazo else None,
        "blocos": blocos, "preparo": preparo, "itens": itens,
        "nomes_blocos": {1: "Ginecologia", 2: "Obstetrícia"},
    }


class IniciarReq(BaseModel):
    quantidade: int = Field(default=TOTAL_PADRAO, description="10, 20, 30, 40, 60, 90 ou 120 questões")
    minutos_por_bloco: Optional[int] = Field(default=None, ge=5, le=180)   # vazio = 2 min por questão


@router.post("/iniciar")
async def iniciar(req: IniciarReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    ativo = await pool.fetchrow(
        "SELECT * FROM tego_simulados_v2 WHERE usuario_id=$1 AND modo='tego_completo' AND status = ANY($2::text[]) ORDER BY created_at DESC LIMIT 1",
        usuario["id"], list(ATIVOS))
    if ativo:
        return await _estado(pool, ativo, usuario)
    if req.quantidade not in QUANTIDADES:
        raise HTTPException(400, "Escolha 10, 20, 30, 40, 60, 90 ou 120 questões.")
    minutos = req.minutos_por_bloco or minutos_sugeridos(req.quantidade)
    row = await pool.fetchrow(
        """INSERT INTO tego_simulados_v2 (usuario_id, modo, total_questoes, tempo_minutos, status, minutos_por_bloco, bloco_atual, preparo)
           VALUES ($1, 'tego_completo', $4, $2, 'preparando', $3, 0, '{"etapa":"iniciando"}'::jsonb) RETURNING *""",
        usuario["id"], minutos * 2, minutos, req.quantidade)
    disparar_preparo(pool, str(row["id"]), usuario["id"])
    return await _estado(pool, row, usuario)


@router.get("/atual")
async def atual(usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    s = await pool.fetchrow(
        "SELECT * FROM tego_simulados_v2 WHERE usuario_id=$1 AND modo='tego_completo' AND status = ANY($2::text[]) ORDER BY created_at DESC LIMIT 1",
        usuario["id"], list(ATIVOS + ("erro",)))
    if not s:
        return {"simulado": None}
    return {"simulado": await _estado(pool, s, usuario)}


@router.get("/{simulado_id}")
async def estado(simulado_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    return await _estado(pool, await _carregar(pool, simulado_id, usuario), usuario)


@router.post("/{simulado_id}/comecar-bloco")
async def comecar_bloco(simulado_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    s = await _fechar_se_expirou(pool, await _carregar(pool, simulado_id, usuario))
    if s["status"] == "pronto":
        await pool.execute("UPDATE tego_simulados_v2 SET status='bloco1', bloco_atual=1, bloco1_inicio=NOW(), iniciado_em=NOW(), atualizado_em=NOW() WHERE id=$1", s["id"])
    elif s["status"] == "intervalo":
        await pool.execute("UPDATE tego_simulados_v2 SET status='bloco2', bloco_atual=2, bloco2_inicio=NOW(), atualizado_em=NOW() WHERE id=$1", s["id"])
    elif s["status"] not in ("bloco1", "bloco2"):
        raise HTTPException(409, "O simulado ainda não está pronto ou já terminou.")
    return await _estado(pool, await _carregar(pool, simulado_id, usuario), usuario)


class ResponderReq(BaseModel):
    ordem: int = Field(ge=1, le=120)
    resposta: Optional[str] = None      # A-D, ou null para apagar
    marcada: Optional[bool] = None


@router.post("/{simulado_id}/responder")
async def responder(simulado_id: str, req: ResponderReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    s = await _fechar_se_expirou(pool, await _carregar(pool, simulado_id, usuario))
    bloco = 1 if s["status"] == "bloco1" else 2 if s["status"] == "bloco2" else None
    if not bloco:
        raise HTTPException(409, "O tempo deste bloco acabou ou ele não foi iniciado.")
    item = await pool.fetchrow("SELECT id, bloco FROM tego_simulado_itens WHERE simulado_id=$1 AND ordem=$2", s["id"], req.ordem)
    if not item or item["bloco"] != bloco:
        raise HTTPException(400, "Esta questão não pertence ao bloco em andamento.")
    sets, vals = [], [item["id"]]
    if req.resposta is not None or "resposta" in req.model_fields_set:
        r = (req.resposta or "").strip().upper()[:1] or None
        if r and r not in "ABCD":
            raise HTTPException(400, "Resposta inválida")
        vals.append(r); sets.append(f"resposta = ${len(vals)}")
        sets.append("respondida_em = NOW()")
    if req.marcada is not None:
        vals.append(req.marcada); sets.append(f"marcada = ${len(vals)}")
    if sets:
        await pool.execute(f"UPDATE tego_simulado_itens SET {', '.join(sets)} WHERE id = $1", *vals)
    return {"ok": True}


@router.post("/{simulado_id}/encerrar-bloco")
async def encerrar_bloco(simulado_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    s = await _fechar_se_expirou(pool, await _carregar(pool, simulado_id, usuario))
    if s["status"] == "bloco1":
        await pool.execute("UPDATE tego_simulados_v2 SET status='intervalo', bloco1_fim=NOW(), atualizado_em=NOW() WHERE id=$1", s["id"])
    elif s["status"] == "bloco2":
        await _finalizar(pool, s, datetime.now(timezone.utc))
    return await _estado(pool, await _carregar(pool, simulado_id, usuario), usuario)


@router.post("/{simulado_id}/abandonar")
async def abandonar(simulado_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    s = await _carregar(pool, simulado_id, usuario)
    if s["status"] in ATIVOS or s["status"] == "erro":
        await pool.execute("UPDATE tego_simulados_v2 SET status='cancelado', atualizado_em=NOW() WHERE id=$1", s["id"])
    return {"ok": True}


async def _finalizar(pool, s, fim: datetime):
    """Corrige, grava no histórico e calcula notas por área e aprovação (≥60% em cada)."""
    async with pool.acquire() as con:
        async with con.transaction():
            atual = await con.fetchrow("SELECT status FROM tego_simulados_v2 WHERE id=$1 FOR UPDATE", s["id"])
            if atual["status"] != "bloco2":
                return
            itens = await con.fetch(
                """SELECT i.ordem, i.bloco, i.area_id, i.questao_id, i.resposta, q.gabarito, q.topico
                   FROM tego_simulado_itens i JOIN tego_questoes q ON q.id = i.questao_id
                   WHERE i.simulado_id = $1""", s["id"])
            tot = {1: [0, 0], 2: [0, 0]}
            linhas = []
            for it in itens:
                resp = (it["resposta"] or "").strip() or None
                gab = (it["gabarito"] or "").strip().upper()
                certo = resp == gab
                tot[it["bloco"]][0] += 1
                tot[it["bloco"]][1] += 1 if certo else 0
                linhas.append((s["id"], s["usuario_id"], it["questao_id"], it["area_id"], it["ordem"], resp, certo, gab, it["topico"]))
            await con.executemany(
                """INSERT INTO tego_respostas_v2 (simulado_id, usuario_id, questao_id, area_id, ordem, resposta, correta, gabarito, topico, dificuldade)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'simulado')""", linhas)
            await con.executemany(
                """UPDATE tego_questoes SET total_respostas = COALESCE(total_respostas,0)+1,
                          total_acertos = COALESCE(total_acertos,0) + $2 WHERE id = $1""",
                [(l[2], 1 if l[6] else 0) for l in linhas])
            n_gin = round(tot[1][1] * 100 / tot[1][0], 2) if tot[1][0] else 0
            n_obs = round(tot[2][1] * 100 / tot[2][0], 2) if tot[2][0] else 0
            total = tot[1][0] + tot[2][0]
            acertos = tot[1][1] + tot[2][1]
            respondidas = sum(1 for l in linhas if l[5])
            nota = round(acertos * 100 / total, 2) if total else 0
            await con.execute(
                """UPDATE tego_simulados_v2 SET status='concluido', bloco2_fim=$2, concluido_em=NOW(), atualizado_em=NOW(),
                          total_respondidas=$3, total_acertos=$4, nota_percentual=$5, nota_ginecologia=$6,
                          nota_obstetricia=$7, aprovado=$8 WHERE id=$1""",
                s["id"], fim, respondidas, acertos, nota, n_gin, n_obs, n_gin >= 60 and n_obs >= 60)
            await con.execute(
                """INSERT INTO banco_aluno (usuario_id, tego_sessoes, tego_acertos, tego_total) VALUES ($1, 1, $2, $3)
                   ON CONFLICT (usuario_id) DO UPDATE SET tego_sessoes = banco_aluno.tego_sessoes + 1,
                     tego_acertos = banco_aluno.tego_acertos + $2, tego_total = banco_aluno.tego_total + $3, updated_at = NOW()""",
                s["usuario_id"], acertos, total)
    await registrar_atividade(pool, s["usuario_id"], "simulado",
                              titulo=f"Simulado completo: {nota}% (Gineco {n_gin}% · Obstetrícia {n_obs}%)",
                              detalhe={"simulado_id": str(s["id"]), "nota": nota, "ginecologia": n_gin,
                                       "obstetricia": n_obs, "aprovado": n_gin >= 60 and n_obs >= 60})


@router.get("/{simulado_id}/resultado")
async def resultado(simulado_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    s = await _fechar_se_expirou(pool, await _carregar(pool, simulado_id, usuario))
    if s["status"] != "concluido":
        raise HTTPException(409, "O resultado sai quando os dois blocos terminarem.")
    rows = await pool.fetch(
        """SELECT i.ordem, i.bloco, i.area_id, i.resposta, i.marcada, q.enunciado, q.alternativa_a, q.alternativa_b,
                  q.alternativa_c, q.alternativa_d, q.gabarito, q.explicacao, q.referencia, q.topico
           FROM tego_simulado_itens i JOIN tego_questoes q ON q.id = i.questao_id
           WHERE i.simulado_id = $1 ORDER BY i.ordem""", s["id"])
    por_area: dict[int, list[int]] = {}
    itens = []
    for r in rows:
        resp = (r["resposta"] or "").strip() or None
        gab = (r["gabarito"] or "").strip().upper()
        par = por_area.setdefault(r["area_id"], [0, 0])
        par[0] += 1
        par[1] += 1 if resp == gab else 0
        itens.append({"ordem": r["ordem"], "bloco": r["bloco"], "area": AREAS_TEGO.get(r["area_id"]),
                      "topico": r["topico"], "enunciado": r["enunciado"], "resposta": resp, "gabarito": gab,
                      "correta": resp == gab, "marcada": r["marcada"], "explicacao": r["explicacao"],
                      "referencia": r["referencia"],
                      "alternativas": {"A": r["alternativa_a"], "B": r["alternativa_b"],
                                       "C": r["alternativa_c"], "D": r["alternativa_d"]}})

    def _dur(a, b):
        return int((b - a).total_seconds() // 60) if a and b else None

    areas = [{"area_id": a, "nome": AREAS_TEGO.get(a), "total": v[0], "acertos": v[1],
              "taxa": round(v[1] * 100 / v[0], 1) if v[0] else None,
              "grande_area": "Obstetrícia" if a in AREAS_OBST else "Ginecologia"}
             for a, v in sorted(por_area.items())]
    acertos = sum(1 for i in itens if i["correta"])
    em_branco = sum(1 for i in itens if not i["resposta"])
    # pontos fortes: ≥70% na área; a reforçar: abaixo dos 60% exigidos na prova
    fortes = sorted((a for a in areas if a["taxa"] is not None and a["taxa"] >= 70), key=lambda a: -a["taxa"])
    fracos = sorted((a for a in areas if a["taxa"] is not None and a["taxa"] < 60), key=lambda a: a["taxa"])

    return {
        "id": str(s["id"]), "concluido_em": s["concluido_em"].isoformat() if s["concluido_em"] else None,
        "nota": float(s["nota_percentual"] or 0), "acertos": acertos, "total": len(itens),
        "erros": len(itens) - acertos - em_branco, "em_branco": em_branco,
        "respondidas": len(itens) - em_branco,
        "ginecologia": float(s["nota_ginecologia"] or 0), "obstetricia": float(s["nota_obstetricia"] or 0),
        "aprovado": bool(s["aprovado"]),
        "minutos_usados": {"ginecologia": _dur(s["bloco1_inicio"], s["bloco1_fim"]),
                           "obstetricia": _dur(s["bloco2_inicio"], s["bloco2_fim"])},
        "por_area": areas,
        "pontos_fortes": [{"nome": a["nome"], "taxa": a["taxa"], "acertos": a["acertos"], "total": a["total"]} for a in fortes],
        "pontos_fracos": [{"nome": a["nome"], "taxa": a["taxa"], "acertos": a["acertos"], "total": a["total"]} for a in fracos],
        "itens": itens,
    }
