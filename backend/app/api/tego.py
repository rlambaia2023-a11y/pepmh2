import logging
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from app.services.medgemma import gerar_resposta
from app.services.db import get_pool

logger = logging.getLogger(__name__)
from app.services.tego import (
    AREAS_TEGO, calcular_resultado, montar_simulado_adaptativo,
    atualizar_flashcard_sm2, nivel_flashcard, DesempenhoArea,
)
from app.prompts.tego_prompts import (
    SYSTEM_TEGO,
    prompt_gerar_questao,
    prompt_gerar_caso_clinico,
    prompt_responder_caso,
    prompt_gerar_flashcards,
    prompt_analise_desempenho,
    prompt_resumo_topico,
)

router = APIRouter()


# ── GERAR QUESTÃO ─────────────────────────────────────────────────────────────

class GerarQuestaoReq(BaseModel):
    area_id: int
    topico: str
    dificuldade: str = "medio"


@router.post("/gerar-questao")
async def gerar_questao(req: GerarQuestaoReq):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, f"area_id inválido. Use 1-12.")
    prompt = prompt_gerar_questao(area, req.topico, req.dificuldade)
    questao, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    return {"questao": questao, "area": area, "fonte": fonte}


# ── LISTAR ÁREAS ──────────────────────────────────────────────────────────────

@router.get("/areas")
async def listar_areas():
    return [{"id": k, "nome": v} for k, v in AREAS_TEGO.items()]


# ── SIMULADO ADAPTATIVO (planejamento) ───────────────────────────────────────

class SimuladoAdaptativoReq(BaseModel):
    desempenho: list[dict]   # [{area_id, taxa_acerto, total}]
    total_questoes: int = 100


@router.post("/simulado/adaptativo")
async def planejar_simulado_adaptativo(req: SimuladoAdaptativoReq):
    desempenho = [
        DesempenhoArea(d["area_id"], d.get("taxa_acerto", 0), d.get("total", 0))
        for d in req.desempenho
    ]
    alocacao = montar_simulado_adaptativo(desempenho, req.total_questoes)
    return {
        "alocacao": [
            {"area_id": k, "area_nome": AREAS_TEGO[k], "questoes": v}
            for k, v in alocacao.items()
        ],
        "total": sum(alocacao.values()),
    }


# ── RESULTADO E ANÁLISE ───────────────────────────────────────────────────────

class ResultadoReq(BaseModel):
    respostas: list[dict]  # [{area_id, correta, tempo_segundos}]


@router.post("/simulado/resultado")
async def calcular_resultado_simulado(req: ResultadoReq):
    resultado = calcular_resultado(req.respostas)
    prompt = prompt_analise_desempenho(resultado)
    analise, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)

    # Persiste simulado no banco se disponível
    simulado_id = None
    pool = await get_pool()
    if pool:
        try:
            total = resultado.get("total_respondidas", 0)
            acertos = resultado.get("total_acertos", 0)
            nota = resultado.get("nota_percentual", 0)
            row = await pool.fetchrow(
                """
                INSERT INTO tego_simulados
                  (modo, total_questoes, total_respondidas, total_acertos,
                   nota_percentual, aprovado, analise_ia, status)
                VALUES ('aleatorio', $1, $2, $3, $4, $5, $6, 'concluido')
                RETURNING id
                """,
                total, total, acertos, nota, nota >= 60, analise,
            )
            simulado_id = str(row["id"])
        except Exception as exc:
            logger.warning("Simulado TEGO não persistido: %s", exc)

    return {**resultado, "analise_ia": analise, "fonte": fonte,
            **({"simulado_id": simulado_id} if simulado_id else {})}


# ── CASO CLÍNICO ──────────────────────────────────────────────────────────────

class GerarCasoReq(BaseModel):
    area_id: int
    topico: str
    dificuldade: str = "medio"


@router.post("/caso/gerar")
async def gerar_caso(req: GerarCasoReq):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    prompt = prompt_gerar_caso_clinico(area, req.topico, req.dificuldade)
    caso, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    return {"caso": caso, "area": area, "fonte": fonte}


class ResponderCasoReq(BaseModel):
    apresentacao: str
    historico_chat: list[dict]
    resposta_medico: str


@router.post("/caso/responder")
async def responder_caso(req: ResponderCasoReq):
    prompt = prompt_responder_caso(
        req.apresentacao, req.historico_chat, req.resposta_medico
    )
    resposta, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    return {"resposta": resposta, "fonte": fonte}


# ── FLASHCARDS ────────────────────────────────────────────────────────────────

class GerarFlashcardsReq(BaseModel):
    area_id: int
    topico: str
    quantidade: int = 10


@router.post("/flashcards/gerar")
async def gerar_flashcards(req: GerarFlashcardsReq):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    prompt = prompt_gerar_flashcards(area, req.topico, req.quantidade)
    cards, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    return {"flashcards_raw": cards, "area": area, "fonte": fonte}


class AtualizarFlashcardReq(BaseModel):
    intervalo_atual: int
    facilidade_atual: float
    qualidade: int   # 0-5


@router.post("/flashcards/atualizar")
async def atualizar_flashcard(req: AtualizarFlashcardReq):
    intervalo, facilidade, proxima = atualizar_flashcard_sm2(
        req.intervalo_atual, req.facilidade_atual, req.qualidade
    )
    return {
        "novo_intervalo": intervalo,
        "nova_facilidade": facilidade,
        "proxima_revisao": proxima.isoformat(),
        "nivel": nivel_flashcard(intervalo),
    }


# ── RESUMO DE TÓPICO ──────────────────────────────────────────────────────────

class ResumoReq(BaseModel):
    area_id: int
    topico: str


@router.post("/resumo")
async def resumo_topico(req: ResumoReq):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    prompt = prompt_resumo_topico(area, req.topico)
    resumo, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    return {"resumo": resumo, "area": area, "topico": req.topico, "fonte": fonte}
