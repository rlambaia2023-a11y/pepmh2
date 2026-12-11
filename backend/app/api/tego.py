import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from app.services.medgemma import gerar_resposta
from app.services.db import get_pool
from app.api.auth import get_usuario_atual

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
    topico: Optional[str] = None
    dificuldade: str = "medio"


def _parsear_questao(texto: str) -> dict:
    """Parseia resposta da IA no formato TEGO para campos estruturados."""
    import re
    linhas = texto.split("\n")
    result: dict = {"enunciado": "", "alternativas": {}, "gabarito": "", "explicacao": ""}

    secao = None
    buf: list[str] = []

    def fechar():
        conteudo = "\n".join(buf).strip()
        if secao == "ENUNCIADO":
            result["enunciado"] = conteudo
        elif secao == "EXPLICACAO":
            result["explicacao"] = conteudo
        buf.clear()

    for linha in linhas:
        # remove marcações de markdown (**, __, #) que a IA às vezes usa
        s = re.sub(r"\*\*|__", "", linha).strip().lstrip("#>").strip()
        if s.startswith("ENUNCIADO:"):
            fechar(); secao = "ENUNCIADO"
            rest = s[len("ENUNCIADO:"):].strip()
            if rest: buf.append(rest)
        elif s.startswith("EXPLICAÇÃO:") or s.startswith("EXPLICACAO:"):
            fechar(); secao = "EXPLICACAO"
        elif re.match(r"^GABARITO\s*:?\s*\(?([A-E])\b", s, re.I):
            result["gabarito"] = re.match(r"^GABARITO\s*:?\s*\(?([A-E])\b", s, re.I).group(1).upper()
            fechar(); secao = None
        elif secao != "EXPLICACAO" and re.match(r"^\(?([A-E])\s*[).:\-–]\s*(.+)$", s):
            m = re.match(r"^\(?([A-E])\s*[).:\-–]\s*(.+)$", s)
            fechar(); secao = None
            result["alternativas"][m.group(1)] = m.group(2).strip()
        elif s.startswith("PALAVRAS-CHAVE:"):
            fechar(); secao = None
        else:
            if secao: buf.append(linha)

    fechar()
    return result


@router.post("/gerar-questao")
async def gerar_questao(req: GerarQuestaoReq, usuario=Depends(get_usuario_atual)):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, f"area_id inválido. Use 1-12.")
    topico = req.topico or area
    prompt = prompt_gerar_questao(area, topico, req.dificuldade)
    def _completa(q: dict) -> bool:
        a = q["alternativas"]
        return bool(q["enunciado"] and q["gabarito"] and all(a.get(x) for x in "ABCD")
                    and q["gabarito"] in a)

    # Gera; se a IA devolver a questão incompleta/fora do formato, tenta mais uma vez
    questao, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    p = _parsear_questao(questao)
    if fonte != "unavailable" and not _completa(p):
        logger.warning("Questão TEGO incompleta (fonte=%s) — gerando novamente", fonte)
        questao, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
        p = _parsear_questao(questao)

    # Persiste questão no banco se disponível
    questao_id = None
    pool = await get_pool()
    if pool:
        try:
            alts = p["alternativas"]
            if _completa(p):
                row = await pool.fetchrow(
                    """
                    INSERT INTO tego_questoes
                      (area_id, topico, dificuldade,
                       enunciado, alternativa_a, alternativa_b, alternativa_c,
                       alternativa_d, alternativa_e, gabarito, explicacao)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
                    RETURNING id
                    """,
                    req.area_id, topico, req.dificuldade,
                    p["enunciado"],
                    alts.get("A", ""), alts.get("B", ""), alts.get("C", ""),
                    alts.get("D", ""), alts.get("E"),
                    p["gabarito"], p["explicacao"] or "-",
                )
                questao_id = str(row["id"])
        except Exception as exc:
            logger.warning("Questão TEGO não persistida: %s", exc)

    return {"questao": questao, "area": area, "fonte": fonte,
            **({"estruturada": p} if _completa(p) else {}),
            **({"questao_id": questao_id} if questao_id else {})}


# ── LISTAR ÁREAS ──────────────────────────────────────────────────────────────

@router.get("/areas")
async def listar_areas():
    return [{"id": k, "nome": v} for k, v in AREAS_TEGO.items()]


# ── SIMULADO ADAPTATIVO (planejamento) ───────────────────────────────────────

class SimuladoAdaptativoReq(BaseModel):
    desempenho: list[dict]   # [{area_id, taxa_acerto, total}]
    total_questoes: int = 100


@router.post("/simulado/adaptativo")
async def planejar_simulado_adaptativo(req: SimuladoAdaptativoReq, usuario=Depends(get_usuario_atual)):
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
async def calcular_resultado_simulado(req: ResultadoReq, usuario=Depends(get_usuario_atual)):
    resultado = calcular_resultado(req.respostas)
    prompt = prompt_analise_desempenho(resultado)
    analise, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)

    # Persiste simulado no banco por usuario_id
    simulado_id = None
    pool = await get_pool()
    if pool:
        try:
            total = resultado.get("total_respondidas", 0)
            acertos = resultado.get("total_acertos", 0)
            nota = resultado.get("nota_percentual", 0)
            row = await pool.fetchrow(
                """
                INSERT INTO tego_simulados_v2
                  (usuario_id, modo, total_questoes, total_respondidas, total_acertos,
                   nota_percentual, aprovado, analise_ia, status)
                VALUES ($1, 'aleatorio', $2, $3, $4, $5, $6, $7, 'concluido')
                RETURNING id
                """,
                usuario["id"], total, total, acertos, nota, nota >= 60, analise,
            )
            simulado_id = str(row["id"])
            # Atualiza banco_aluno com totais
            await pool.execute(
                """
                INSERT INTO banco_aluno (usuario_id, tego_sessoes, tego_acertos, tego_total)
                VALUES ($1, 1, $2, $3)
                ON CONFLICT (usuario_id) DO UPDATE SET
                  tego_sessoes = banco_aluno.tego_sessoes + 1,
                  tego_acertos = banco_aluno.tego_acertos + $2,
                  tego_total   = banco_aluno.tego_total   + $3,
                  updated_at   = NOW()
                """,
                usuario["id"], acertos, total,
            )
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
async def gerar_caso(req: GerarCasoReq, usuario=Depends(get_usuario_atual)):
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
async def responder_caso(req: ResponderCasoReq, usuario=Depends(get_usuario_atual)):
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
async def gerar_flashcards(req: GerarFlashcardsReq, usuario=Depends(get_usuario_atual)):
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
async def resumo_topico(req: ResumoReq, usuario=Depends(get_usuario_atual)):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    prompt = prompt_resumo_topico(area, req.topico)
    resumo, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    return {"resumo": resumo, "area": area, "topico": req.topico, "fonte": fonte}


# ── HISTÓRICO DO USUÁRIO ──────────────────────────────────────────────────────

@router.get("/historico")
async def historico_usuario(usuario=Depends(get_usuario_atual)):
    """Retorna simulados e desempenho por área do usuário autenticado."""
    pool = await get_pool()
    if not pool:
        return {"simulados": [], "banco": {}}
    try:
        simulados = await pool.fetch(
            """
            SELECT id, modo, total_questoes, total_respondidas, total_acertos,
                   nota_percentual, aprovado, status, created_at
            FROM tego_simulados_v2
            WHERE usuario_id = $1
            ORDER BY created_at DESC LIMIT 20
            """,
            usuario["id"],
        )
        banco = await pool.fetchrow(
            "SELECT tego_sessoes, tego_acertos, tego_total, areas_fortes, areas_fracas FROM banco_aluno WHERE usuario_id = $1",
            usuario["id"],
        )
        return {
            "simulados": [dict(r) for r in simulados],
            "banco": dict(banco) if banco else {},
        }
    except Exception as exc:
        logger.warning("Erro ao buscar histórico TEGO: %s", exc)
        return {"simulados": [], "banco": {}}
