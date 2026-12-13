"""
Simulado completo no formato da 1ª fase do TEGO:
o aluno escolhe 10, 20, 30, 40, 60, 90 ou 120 questões de 4 alternativas — metade no
bloco 1 (Ginecologia) e metade no bloco 2 (Obstetrícia). O padrão é 120 (60 + 60, 2 h cada). Questões vêm do banco (tego_questoes); o que faltar é gerado
pela IA em lotes, em segundo plano, e passa a fazer parte do banco.
"""
import asyncio
import json
import logging
import random
import re
from typing import Any, Optional

from app.services.medgemma import gerar_resposta
from app.services.tego import AREAS_TEGO, DISTRIBUICAO_TEGO

logger = logging.getLogger(__name__)

QUESTOES_POR_BLOCO = 60
MINUTOS_PADRAO = 120
QUANTIDADES = (10, 20, 30, 40, 60, 90, 120)   # opções de tamanho do simulado
TOTAL_PADRAO = 120


def minutos_sugeridos(total: int) -> int:
    """Mesmo ritmo da prova: 2 minutos por questão (60 questões → 2 h por bloco)."""
    return max(10, (total // 2) * 2)
LOTE = 5            # questões por chamada à IA
PARALELO = 3        # chamadas simultâneas à IA

AREAS_OBST = [1, 2, 12]
AREAS_GIN = [a for a in AREAS_TEGO if a not in AREAS_OBST]

# Temas mais cobrados por área — dá variedade às questões geradas
TOPICOS: dict[int, list[str]] = {
    1: ["assistência ao parto e partograma", "pré-natal de baixo risco e exames", "puerpério normal e lactação",
        "mecanismo de parto", "indução do parto e maturação cervical", "modificações gravídicas",
        "vitalidade fetal intraparto", "analgesia de parto", "datação da gestação", "suplementação na gestação"],
    2: ["pré-eclâmpsia e eclâmpsia", "síndrome HELLP", "diabetes gestacional", "hemorragia pós-parto",
        "placenta prévia e descolamento prematuro", "trabalho de parto prematuro", "rotura prematura de membranas",
        "isoimunização Rh", "gestação gemelar", "infecções congênitas (sífilis, toxoplasmose, CMV)",
        "restrição de crescimento fetal", "tromboembolismo na gestação", "abortamento e gestação ectópica",
        "doença trofoblástica gestacional"],
    12: ["rastreamento de aneuploidias", "dopplervelocimetria", "malformações fetais", "hidropisia fetal",
         "ultrassonografia morfológica", "procedimentos invasivos fetais"],
    3: ["sangramento uterino anormal (PALM-COEIN)", "endometriose", "miomatose uterina", "dor pélvica crônica",
        "massas anexiais", "amenorreia primária e secundária", "doença inflamatória pélvica", "pólipos e hiperplasia endometrial"],
    4: ["rastreamento do câncer de colo e HPV", "lesões precursoras do colo", "câncer de endométrio",
        "câncer de ovário", "câncer de vulva", "estadiamento FIGO"],
    5: ["propedêutica do casal infértil", "indução da ovulação", "síndrome de hiperestímulo ovariano",
        "reserva ovariana", "fertilização in vitro"],
    6: ["síndrome dos ovários policísticos", "hiperprolactinemia", "hiperandrogenismo", "puberdade precoce",
        "insuficiência ovariana prematura"],
    7: ["rastreamento mamográfico e BI-RADS", "nódulo mamário", "câncer de mama", "mastites e mastalgia",
        "derrame papilar"],
    8: ["incontinência urinária de esforço", "bexiga hiperativa", "prolapso genital (POP-Q)", "infecção urinária de repetição"],
    9: ["vulvovaginites", "sífilis", "HIV na mulher", "uretrites e cervicites", "úlceras genitais", "HPV e verrugas genitais"],
    10: ["critérios de elegibilidade da OMS", "DIU de cobre e hormonal", "contracepção de emergência",
         "contraceptivos hormonais combinados", "métodos de longa duração"],
    11: ["terapia hormonal da menopausa", "osteoporose pós-menopausa", "síndrome geniturinária da menopausa",
         "sintomas vasomotores e alternativas não hormonais"],
}

SYSTEM_LOTE = """Você é examinador da prova TEGO (FEBRASGO) com experiência em elaborar questões de título.
Regras absolutas:
- Cada questão tem vinheta clínica objetiva e EXATAMENTE 4 alternativas (A, B, C, D), uma única correta.
- Gabarito único e inequívoco, baseado em diretrizes FEBRASGO / Ministério da Saúde vigentes.
- Distribua as letras corretas entre A, B, C e D; não concentre numa letra.
- Distratores plausíveis, do mesmo tipo da resposta certa.
- Explicação curta: por que a correta está certa e por que cada distratora está errada; cite a diretriz.
- Português do Brasil. Nunca invente referências.
- Responda SOMENTE com JSON válido, sem texto fora dele."""


def distribuicao_bloco(areas: list[int], total: int = QUESTOES_POR_BLOCO) -> dict[int, int]:
    """Reparte as questões do bloco entre as áreas, proporcional ao peso da prova."""
    pesos = {a: DISTRIBUICAO_TEGO.get(a, 1) for a in areas}
    soma = sum(pesos.values())
    exato = {a: total * p / soma for a, p in pesos.items()}
    alocado = {a: int(v) for a, v in exato.items()}
    faltam = total - sum(alocado.values())
    for a in sorted(exato, key=lambda x: exato[x] - alocado[x], reverse=True)[:faltam]:
        alocado[a] += 1
    return alocado


def _prompt_lote(area_id: int, topicos: list[str]) -> str:
    itens = "\n".join(f"{i + 1}. {t}" for i, t in enumerate(topicos))
    return f"""Elabore {len(topicos)} questões inéditas no padrão da 1ª fase do TEGO.
Área: {AREAS_TEGO[area_id]}
Uma questão para cada tema:
{itens}

Formato JSON (lista):
[{{"topico": "...", "enunciado": "...", "alternativas": {{"A": "...", "B": "...", "C": "...", "D": "..."}},
  "gabarito": "A|B|C|D", "explicacao": "...", "referencia": "..."}}]"""


def _extrair_json(texto: str) -> list[dict]:
    texto = texto.strip()
    texto = re.sub(r"^```(?:json)?|```$", "", texto, flags=re.M).strip()
    try:
        dados = json.loads(texto)
    except json.JSONDecodeError:
        m = re.search(r"\[.*\]", texto, re.S)
        if not m:
            return []
        try:
            dados = json.loads(m.group(0))
        except json.JSONDecodeError:
            return []
    if isinstance(dados, dict):
        dados = dados.get("questoes") or dados.get("questions") or [dados]
    return [d for d in dados if isinstance(d, dict)]


def _valida(q: dict) -> Optional[dict]:
    alts = q.get("alternativas") or {}
    if not isinstance(alts, dict):
        return None
    alts = {str(k).strip().upper()[:1]: str(v).strip() for k, v in alts.items()}
    gab = str(q.get("gabarito", "")).strip().upper()[:1]
    enun = str(q.get("enunciado", "")).strip()
    if gab not in "ABCD" or not gab or len(enun) < 40:
        return None
    if not all(alts.get(x) for x in "ABCD") or "E" in alts:
        return None
    if len({alts[x].lower() for x in "ABCD"}) < 4:   # alternativas repetidas
        return None
    return {
        "enunciado": enun, "alternativas": alts, "gabarito": gab,
        "explicacao": str(q.get("explicacao", "")).strip() or "-",
        "referencia": str(q.get("referencia", "")).strip() or None,
        "topico": str(q.get("topico", "")).strip() or None,
    }


async def gerar_lote(pool, area_id: int, n: int, dificuldade: str = "medio") -> int:
    """Gera até n questões da área e grava no banco. Devolve quantas foram salvas."""
    temas = TOPICOS.get(area_id, [AREAS_TEGO[area_id]])
    escolhidos = random.sample(temas, k=min(n, len(temas))) + random.choices(temas, k=max(0, n - len(temas)))
    texto, fonte = await gerar_resposta(_prompt_lote(area_id, escolhidos), SYSTEM_LOTE, max_tokens=8192, json_mode=True)
    if fonte == "unavailable":
        return 0
    salvas = 0
    for bruta in _extrair_json(texto)[:n]:
        q = _valida(bruta)
        if not q:
            continue
        try:
            await pool.execute(
                """INSERT INTO tego_questoes
                     (area_id, topico, dificuldade, enunciado, alternativa_a, alternativa_b, alternativa_c,
                      alternativa_d, alternativa_e, gabarito, explicacao, referencia)
                   VALUES ($1, $2, $3::tego_dificuldade, $4, $5, $6, $7, $8, NULL, $9, $10, $11)""",
                area_id, q["topico"], dificuldade, q["enunciado"], q["alternativas"]["A"], q["alternativas"]["B"],
                q["alternativas"]["C"], q["alternativas"]["D"], q["gabarito"], q["explicacao"], q["referencia"],
            )
            salvas += 1
        except Exception as exc:
            logger.warning("Questão do lote não salva: %s", exc)
    return salvas


async def _selecionar(pool, usuario_id, area_id: int, n: int, ja_usadas: set) -> list[str]:
    """Questões de 4 alternativas da área: primeiro as que o aluno nunca viu."""
    rows = await pool.fetch(
        """SELECT q.id, (r.questao_id IS NOT NULL) AS vista
           FROM tego_questoes q
           LEFT JOIN (SELECT DISTINCT questao_id FROM tego_respostas_v2 WHERE usuario_id = $1) r
                  ON r.questao_id = q.id
           WHERE q.area_id = $2 AND q.alternativa_e IS NULL
             AND q.gabarito IN ('A','B','C','D')
           ORDER BY (r.questao_id IS NOT NULL), random()""",
        usuario_id, area_id,
    )
    escolhidas = []
    for r in rows:
        if r["id"] in ja_usadas:
            continue
        escolhidas.append(r)
        if len(escolhidas) >= n:
            break
    return escolhidas


async def _contar_ineditas(pool, usuario_id, area_id: int) -> int:
    return await pool.fetchval(
        """SELECT COUNT(*) FROM tego_questoes q
           WHERE q.area_id = $2 AND q.alternativa_e IS NULL AND q.gabarito IN ('A','B','C','D')
             AND NOT EXISTS (SELECT 1 FROM tego_respostas_v2 r WHERE r.usuario_id = $1 AND r.questao_id = q.id)""",
        usuario_id, area_id,
    )


_TAREFAS: dict[str, asyncio.Task] = {}


def preparo_em_andamento(simulado_id: str) -> bool:
    t = _TAREFAS.get(simulado_id)
    return bool(t and not t.done())


def cancelar_preparo(simulado_id: str) -> None:
    t = _TAREFAS.pop(str(simulado_id), None)
    if t and not t.done():
        t.cancel()


def disparar_preparo(pool, simulado_id: str, usuario_id) -> None:
    if preparo_em_andamento(simulado_id):
        return
    _TAREFAS[simulado_id] = asyncio.create_task(preparar_simulado(pool, simulado_id, usuario_id))


async def _atualizar_preparo(pool, simulado_id, **campos):
    await pool.execute(
        """UPDATE tego_simulados_v2 SET preparo = COALESCE(preparo, '{}'::jsonb) || $2::jsonb,
                  atualizado_em = NOW() WHERE id = $1""",
        simulado_id, json.dumps(campos),
    )


async def preparar_simulado(pool, simulado_id, usuario_id) -> None:
    """Completa o banco (gerando o que faltar) e monta os itens do simulado no tamanho escolhido."""
    try:
        total = await pool.fetchval("SELECT total_questoes FROM tego_simulados_v2 WHERE id = $1", simulado_id)
        if total not in QUANTIDADES:
            total = TOTAL_PADRAO
        por_bloco = total // 2
        plano = {1: distribuicao_bloco(AREAS_GIN, por_bloco), 2: distribuicao_bloco(AREAS_OBST, por_bloco)}
        # 1) quantas inéditas faltam por área
        faltas: dict[int, int] = {}
        for bloco in (1, 2):
            for area, n in plano[bloco].items():
                if n <= 0:
                    continue
                ineditas = await _contar_ineditas(pool, usuario_id, area)
                if ineditas < n:
                    faltas[area] = n - ineditas
        total_gerar = sum(faltas.values())
        await _atualizar_preparo(pool, simulado_id, etapa="gerando", a_gerar=total_gerar, geradas=0)

        # 2) gera em lotes, algumas chamadas em paralelo
        if total_gerar:
            sem = asyncio.Semaphore(PARALELO)
            geradas = 0
            lock = asyncio.Lock()

            async def _um_lote(area, n):
                nonlocal geradas
                async with sem:
                    try:
                        s = await gerar_lote(pool, area, n)
                    except Exception as exc:
                        logger.warning("Lote da área %s falhou: %s", area, exc)
                        s = 0
                async with lock:
                    geradas += s
                    await _atualizar_preparo(pool, simulado_id, geradas=geradas)

            tarefas = []
            for area, falta in faltas.items():
                # pede uma folga de 20% para compensar questões descartadas na validação
                pedir = falta + max(1, falta // 5)
                while pedir > 0:
                    tarefas.append(_um_lote(area, min(LOTE, pedir)))
                    pedir -= LOTE
            await asyncio.gather(*tarefas)

        # 3) monta os itens: Ginecologia (primeira metade) e Obstetrícia (segunda), áreas embaralhadas
        await _atualizar_preparo(pool, simulado_id, etapa="montando")
        usadas: set = set()
        itens: list[tuple[int, Any, int]] = []
        faltando = 0
        for bloco in (1, 2):
            selecao = []
            for area, n in plano[bloco].items():
                if n <= 0:
                    continue
                rows = await _selecionar(pool, usuario_id, area, n, usadas)
                faltando += n - len(rows)
                for r in rows:
                    usadas.add(r["id"])
                    selecao.append((bloco, r["id"], area))
            random.shuffle(selecao)
            itens.extend(selecao)

        if faltando > 0:
            await pool.execute(
                """UPDATE tego_simulados_v2 SET status = 'erro', atualizado_em = NOW(),
                          preparo = COALESCE(preparo,'{}'::jsonb) || $2::jsonb WHERE id = $1""",
                simulado_id, json.dumps({"etapa": "erro", "mensagem":
                    f"Faltaram {faltando} questões no banco e a IA não conseguiu gerar. Tente de novo em alguns minutos."}),
            )
            return

        async with pool.acquire() as con:
            async with con.transaction():
                await con.execute("DELETE FROM tego_simulado_itens WHERE simulado_id = $1", simulado_id)
                await con.executemany(
                    """INSERT INTO tego_simulado_itens (simulado_id, ordem, bloco, questao_id, area_id)
                       VALUES ($1, $2, $3, $4, $5)""",
                    [(simulado_id, i + 1, b, q, a) for i, (b, q, a) in enumerate(itens)],
                )
                await con.execute(
                    """UPDATE tego_simulados_v2 SET status = 'pronto', total_questoes = $2, atualizado_em = NOW(),
                              preparo = COALESCE(preparo,'{}'::jsonb) || '{"etapa":"pronto"}'::jsonb
                       WHERE id = $1""",
                    simulado_id, len(itens),
                )
    except Exception as exc:
        logger.exception("Falha ao preparar simulado %s", simulado_id)
        try:
            await pool.execute(
                """UPDATE tego_simulados_v2 SET status = 'erro', atualizado_em = NOW(),
                          preparo = COALESCE(preparo,'{}'::jsonb) || $2::jsonb WHERE id = $1""",
                simulado_id, json.dumps({"etapa": "erro", "mensagem": f"Erro ao preparar: {exc}"[:300]}),
            )
        except Exception:
            pass
    finally:
        _TAREFAS.pop(str(simulado_id), None)
