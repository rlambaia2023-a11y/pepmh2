import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from typing import Optional
from app.services.medgemma import gerar_resposta
from app.services.db import get_pool
from app.api.auth import get_usuario_atual

logger = logging.getLogger(__name__)
from app.services.tego import (
    AREAS_TEGO, calcular_resultado, montar_simulado_adaptativo,
    atualizar_flashcard_sm2, nivel_flashcard, DesempenhoArea,
)
from app.services.historico import registrar_atividade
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

DIFICULDADES = ("facil", "medio", "dificil")


class GerarQuestaoReq(BaseModel):
    area_id: int
    topico: Optional[str] = Field(default=None, max_length=200)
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
        raise HTTPException(400, "area_id inválido. Use 1-12.")
    if req.dificuldade not in DIFICULDADES:
        raise HTTPException(400, "Dificuldade inválida. Use facil, medio ou dificil.")
    # Sem tópico escolhido: sorteia um dos temas mais cobrados da área (dá variedade às questões)
    topico = (req.topico or "").strip()
    if not topico:
        import random
        from app.services.simulado import TOPICOS
        topico = random.choice(TOPICOS.get(req.area_id) or [area])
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

    return {"questao": questao, "area": area, "area_id": req.area_id, "topico": topico,
            "dificuldade": req.dificuldade, "fonte": fonte,
            **({"estruturada": p} if _completa(p) else {}),
            **({"questao_id": questao_id} if questao_id else {})}


# ── REGISTRAR RESPOSTA (alimenta histórico, dashboard e comparação) ────────────

class RespostaReq(BaseModel):
    questao_id: Optional[str] = None
    area_id: Optional[int] = None
    topico: Optional[str] = None
    dificuldade: Optional[str] = None
    resposta: str
    gabarito: Optional[str] = None      # usado só se a questão não estiver no banco
    tempo_segundos: Optional[int] = None


@router.post("/resposta")
async def registrar_resposta(req: RespostaReq, usuario=Depends(get_usuario_atual)):
    resposta = (req.resposta or "").strip().upper()[:1]
    if resposta not in "ABCDE" or not resposta:
        raise HTTPException(400, "Resposta inválida")
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")

    area_id, topico, dificuldade = req.area_id, req.topico, req.dificuldade
    gabarito = (req.gabarito or "").strip().upper()[:1] or None
    questao_id = None
    if req.questao_id:
        try:
            q = await pool.fetchrow(
                "SELECT id, gabarito, area_id, topico, dificuldade::text AS dificuldade FROM tego_questoes WHERE id = $1::uuid",
                req.questao_id,
            )
        except Exception:
            q = None
        if q:
            # o gabarito oficial vem do banco, nunca do navegador
            questao_id, gabarito = q["id"], q["gabarito"].strip().upper()
            area_id = area_id or q["area_id"]
            topico = topico or q["topico"]
            dificuldade = dificuldade or q["dificuldade"]
    if not gabarito:
        raise HTTPException(400, "Gabarito desconhecido para esta questão")
    if area_id is not None and area_id not in AREAS_TEGO:
        area_id = None
    correta = resposta == gabarito
    tempo = req.tempo_segundos if req.tempo_segundos and 0 < req.tempo_segundos < 6 * 3600 else None

    await pool.execute(
        """INSERT INTO tego_respostas_v2
             (usuario_id, questao_id, area_id, resposta, correta, tempo_segundos, gabarito, topico, dificuldade)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)""",
        usuario["id"], questao_id, area_id, resposta, correta, tempo, gabarito, topico, dificuldade,
    )
    await pool.execute(
        """INSERT INTO banco_aluno (usuario_id, tego_acertos, tego_total) VALUES ($1, $2, 1)
           ON CONFLICT (usuario_id) DO UPDATE SET
             tego_acertos = banco_aluno.tego_acertos + $2,
             tego_total   = banco_aluno.tego_total + 1, updated_at = NOW()""",
        usuario["id"], 1 if correta else 0,
    )

    distribuicao, total_q = {}, 0
    if questao_id:
        try:
            await pool.execute(
                """UPDATE tego_questoes SET total_respostas = COALESCE(total_respostas,0) + 1,
                          total_acertos = COALESCE(total_acertos,0) + $2 WHERE id = $1""",
                questao_id, 1 if correta else 0,
            )
        except Exception as exc:
            logger.warning("Contador da questão não atualizado: %s", exc)
        rows = await pool.fetch(
            "SELECT resposta, COUNT(*) AS n FROM tego_respostas_v2 WHERE questao_id = $1 GROUP BY resposta",
            questao_id,
        )
        total_q = sum(r["n"] for r in rows)
        distribuicao = {r["resposta"].strip(): round(r["n"] * 100 / total_q) for r in rows if r["resposta"]}

    return {"correta": correta, "gabarito": gabarito,
            "distribuicao": distribuicao, "total_respostas_questao": total_q}


# ── LISTAR ÁREAS ──────────────────────────────────────────────────────────────

@router.get("/areas")
async def listar_areas():
    return [{"id": k, "nome": v} for k, v in AREAS_TEGO.items()]


# ── SIMULADO ADAPTATIVO (planejamento) ───────────────────────────────────────

class SimuladoAdaptativoReq(BaseModel):
    desempenho: list[dict]   # [{area_id, taxa_acerto, total}]
    total_questoes: int = Field(default=100, ge=1, le=200)


@router.post("/simulado/adaptativo")
async def planejar_simulado_adaptativo(req: SimuladoAdaptativoReq, usuario=Depends(get_usuario_atual)):
    try:
        desempenho = [
            DesempenhoArea(int(d["area_id"]), float(d.get("taxa_acerto", 0)), int(d.get("total", 0)))
            for d in req.desempenho if int(d.get("area_id", 0)) in AREAS_TEGO
        ]
    except (KeyError, TypeError, ValueError):
        raise HTTPException(400, "Desempenho em formato inválido.")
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
    respostas = [r for r in req.respostas if isinstance(r, dict) and r.get("area_id") is not None]
    if not respostas:
        raise HTTPException(400, "Envie as respostas do simulado (com area_id e correta).")
    resultado = calcular_resultado(respostas)
    prompt = prompt_analise_desempenho(resultado)
    analise, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)

    # Persiste simulado no banco por usuario_id
    simulado_id = None
    pool = await get_pool()
    if pool:
        try:
            # calcular_resultado devolve "total", "acertos" e "nota" (antes lia nomes errados e gravava sempre 0)
            total = resultado.get("total", 0)
            acertos = resultado.get("acertos", 0)
            nota = resultado.get("nota", 0)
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
    topico: str = Field(min_length=1, max_length=200)
    dificuldade: str = "medio"


@router.post("/caso/gerar")
async def gerar_caso(req: GerarCasoReq, usuario=Depends(get_usuario_atual)):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    if req.dificuldade not in DIFICULDADES:
        raise HTTPException(400, "Dificuldade inválida. Use facil, medio ou dificil.")
    prompt = prompt_gerar_caso_clinico(area, req.topico, req.dificuldade)
    caso, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    if fonte != "unavailable":
        titulo = next((l.split(":", 1)[1].strip() for l in caso.splitlines()
                       if l.strip().upper().startswith("TÍTULO:") or l.strip().upper().startswith("TITULO:")), req.topico)
        await registrar_atividade(await get_pool(), usuario["id"], "caso", area_id=req.area_id,
                                  topico=req.topico, titulo=titulo.replace("*", "").strip())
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
    if fonte != "unavailable":
        await registrar_atividade(await get_pool(), usuario["id"], "caso_resposta",
                                  titulo=req.resposta_medico[:160])
    return {"resposta": resposta, "fonte": fonte}


# ── FLASHCARDS ────────────────────────────────────────────────────────────────

class GerarFlashcardsReq(BaseModel):
    area_id: int
    topico: str = Field(min_length=1, max_length=200)
    quantidade: int = Field(default=10, ge=1, le=30)


@router.post("/flashcards/gerar")
async def gerar_flashcards(req: GerarFlashcardsReq, usuario=Depends(get_usuario_atual)):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    prompt = prompt_gerar_flashcards(area, req.topico, req.quantidade)
    cards, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)

    # Salva os cartões do usuário para a repetição espaçada funcionar de verdade
    salvos: list[dict] = []
    pool = await get_pool()
    if pool and fonte != "unavailable":
        import re as _re
        for bloco in [b for b in cards.split("---") if b.strip()]:
            fm = _re.search(r"FRENTE:\s*(.+?)(?=VERSO:|$)", bloco.replace("**", ""), _re.S)
            vm = _re.search(r"VERSO:\s*(.+?)$", bloco.replace("**", ""), _re.S)
            if not (fm and vm):
                continue
            frente, verso = fm.group(1).strip(), vm.group(1).strip()
            try:
                row = await pool.fetchrow(
                    """INSERT INTO tego_flashcards_v2 (usuario_id, area_id, topico, frente, verso)
                       VALUES ($1, $2, $3, $4, $5) RETURNING id""",
                    usuario["id"], req.area_id, req.topico, frente, verso,
                )
                salvos.append({"id": str(row["id"]), "frente": frente, "verso": verso})
            except Exception as exc:
                logger.warning("Flashcard não salvo: %s", exc)
        if salvos:
            await registrar_atividade(pool, usuario["id"], "flashcards", area_id=req.area_id, topico=req.topico,
                                      titulo=f"{len(salvos)} flashcards: {req.topico}")
    return {"flashcards_raw": cards, "area": area, "fonte": fonte, "cards": salvos}


@router.get("/flashcards/pendentes")
async def flashcards_pendentes(usuario=Depends(get_usuario_atual)):
    """Cartões do usuário com revisão vencida (hoje ou antes)."""
    pool = await get_pool()
    if not pool:
        return {"cards": []}
    rows = await pool.fetch(
        """SELECT id, frente, verso, area_id, topico, nivel, intervalo_dias, facilidade
           FROM tego_flashcards_v2 WHERE usuario_id = $1 AND proxima_revisao <= CURRENT_DATE
           ORDER BY proxima_revisao, created_at LIMIT 50""",
        usuario["id"],
    )
    return {"cards": [{**dict(r), "id": str(r["id"]), "facilidade": float(r["facilidade"])} for r in rows]}


class AtualizarFlashcardReq(BaseModel):
    intervalo_atual: int = 1
    facilidade_atual: float = 2.5
    qualidade: int   # 0-5
    flashcard_id: Optional[str] = None


@router.post("/flashcards/atualizar")
async def atualizar_flashcard(req: AtualizarFlashcardReq, usuario=Depends(get_usuario_atual)):
    intervalo_atual, facilidade_atual = req.intervalo_atual, req.facilidade_atual
    pool = await get_pool()
    row = None
    if pool and req.flashcard_id:
        try:
            row = await pool.fetchrow(
                "SELECT id, intervalo_dias, facilidade FROM tego_flashcards_v2 WHERE id = $1::uuid AND usuario_id = $2",
                req.flashcard_id, usuario["id"],
            )
        except Exception:
            row = None
        if row:  # usa o estado salvo do cartão, não valores fixos
            intervalo_atual, facilidade_atual = row["intervalo_dias"], float(row["facilidade"])
    intervalo, facilidade, proxima = atualizar_flashcard_sm2(
        intervalo_atual, facilidade_atual, max(0, min(5, req.qualidade))
    )
    if row:
        await pool.execute(
            """UPDATE tego_flashcards_v2 SET intervalo_dias = $2, facilidade = $3, proxima_revisao = $4,
                      nivel = $5, total_revisoes = total_revisoes + 1, ultima_revisao = NOW()
               WHERE id = $1""",
            row["id"], intervalo, facilidade, proxima, nivel_flashcard(intervalo),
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
    topico: str = Field(min_length=1, max_length=200)


@router.post("/resumo")
async def resumo_topico(req: ResumoReq, usuario=Depends(get_usuario_atual)):
    area = AREAS_TEGO.get(req.area_id)
    if not area:
        raise HTTPException(400, "area_id inválido.")
    prompt = prompt_resumo_topico(area, req.topico)
    resumo, fonte = await gerar_resposta(prompt, SYSTEM_TEGO)
    if fonte != "unavailable":
        await registrar_atividade(await get_pool(), usuario["id"], "resumo", area_id=req.area_id,
                                  topico=req.topico, titulo=f"Resumo: {req.topico}")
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
