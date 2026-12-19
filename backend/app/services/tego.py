"""
Motor do módulo TEGO: seleção adaptativa de questões e algoritmo de repetição espaçada (SM-2).
"""
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Optional
import math

from app.services.datas import hoje_br

# ─────────────────────────────────────────
# ÁREAS DO TEGO (espelho do banco)
# ─────────────────────────────────────────
AREAS_TEGO = {
    1:  "Obstetrícia Normal",
    2:  "Obstetrícia de Alto Risco",
    3:  "Ginecologia Geral",
    4:  "GO Oncológica",
    5:  "Reprodução Humana Assistida",
    6:  "Endocrinologia Ginecológica",
    7:  "Mastologia",
    8:  "Uroginecologia e Assoalho Pélvico",
    9:  "Infecções Genitais / IST",
    10: "Contracepção e Planejamento Familiar",
    11: "Climatério e Menopausa",
    12: "Medicina Fetal e Diagnóstico Pré-natal",
}

# Distribuição de questões por área no TEGO real (100 questões)
DISTRIBUICAO_TEGO = {
    1: 20,  # Obstetrícia Normal
    2: 20,  # Obstetrícia Alto Risco
    3: 15,  # Ginecologia Geral
    4: 10,  # GO Oncológica
    5:  8,  # Reprodução Humana
    6:  6,  # Endocrinologia
    7:  5,  # Mastologia
    8:  4,  # Uroginecologia
    9:  4,  # IST
    10: 3,  # Contracepção
    11: 3,  # Climatério
    12: 2,  # Medicina Fetal
}


# ─────────────────────────────────────────
# SELEÇÃO ADAPTATIVA
# ─────────────────────────────────────────

@dataclass
class DesempenhoArea:
    area_id: int
    taxa_acerto: float   # 0-100
    total: int


def calcular_prioridade(desempenho: list[DesempenhoArea]) -> dict[int, float]:
    """
    Áreas com menor taxa de acerto recebem maior peso.
    Áreas nunca estudadas têm peso máximo.
    """
    pesos: dict[int, float] = {}
    for d in desempenho:
        if d.total == 0:
            pesos[d.area_id] = 2.0  # nunca estudada → máxima prioridade
        else:
            # inversamente proporcional à taxa de acerto
            pesos[d.area_id] = max(0.1, (100 - d.taxa_acerto) / 100 * 2)

    # Áreas sem histórico → peso máximo
    for area_id in AREAS_TEGO:
        if area_id not in pesos:
            pesos[area_id] = 2.0

    return pesos


def montar_simulado_adaptativo(
    desempenho: list[DesempenhoArea],
    total: int = 100,
) -> dict[int, int]:
    """Retorna {area_id: n_questoes} para o simulado adaptativo."""
    pesos = calcular_prioridade(desempenho)
    peso_total = sum(pesos.values())
    alocacao: dict[int, int] = {}

    for area_id, peso in pesos.items():
        n = round((peso / peso_total) * total)
        n = max(1, min(n, DISTRIBUICAO_TEGO.get(area_id, 10) + 5))
        alocacao[area_id] = n

    # Ajuste para bater exatamente `total`
    diff = total - sum(alocacao.values())
    if diff != 0:
        maior = max(alocacao, key=lambda k: pesos[k])
        alocacao[maior] += diff

    return alocacao


# ─────────────────────────────────────────
# RESULTADO DE SIMULADO
# ─────────────────────────────────────────

def calcular_resultado(
    respostas: list[dict],  # [{area_id, correta, tempo_segundos}]
) -> dict:
    total = len(respostas)
    acertos = sum(1 for r in respostas if r.get("correta"))
    nota = round((acertos / total) * 100, 1) if total else 0
    aprovado = nota >= 60

    por_area: dict[int, dict] = {}
    for r in respostas:
        a = r["area_id"]
        if a not in por_area:
            por_area[a] = {"total": 0, "acertos": 0, "nome": AREAS_TEGO.get(a, "?")}
        por_area[a]["total"] += 1
        if r.get("correta"):
            por_area[a]["acertos"] += 1

    for a in por_area.values():
        a["taxa"] = round((a["acertos"] / a["total"]) * 100, 1) if a["total"] else 0

    pontos_fortes = [v["nome"] for v in por_area.values() if v["taxa"] >= 70]
    pontos_fracos = [v["nome"] for v in por_area.values() if v["taxa"] < 50]

    return {
        "total": total,
        "acertos": acertos,
        "nota": nota,
        "aprovado": aprovado,
        "por_area": por_area,
        "pontos_fortes": pontos_fortes,
        "pontos_fracos": pontos_fracos,
    }


# ─────────────────────────────────────────
# REPETIÇÃO ESPAÇADA — Algoritmo SM-2
# ─────────────────────────────────────────

def atualizar_flashcard_sm2(
    intervalo_atual: int,
    facilidade_atual: float,
    qualidade: int,          # 0-5: 0=errou, 3=lembrou com dificuldade, 5=perfeito
) -> tuple[int, float, date]:
    """
    Retorna (novo_intervalo_dias, nova_facilidade, proxima_revisao).
    q >= 3 = correto; q < 3 = esqueceu (volta para o início).
    """
    if qualidade < 3:
        novo_intervalo = 1
        nova_facilidade = max(1.3, facilidade_atual - 0.2)
    else:
        if intervalo_atual <= 1:
            novo_intervalo = 1
        elif intervalo_atual == 1:
            novo_intervalo = 6
        else:
            novo_intervalo = round(intervalo_atual * facilidade_atual)

        nova_facilidade = facilidade_atual + (0.1 - (5 - qualidade) * (0.08 + (5 - qualidade) * 0.02))
        nova_facilidade = max(1.3, nova_facilidade)

    proxima = hoje_br() + timedelta(days=novo_intervalo)
    return novo_intervalo, round(nova_facilidade, 2), proxima


def nivel_flashcard(intervalo: int) -> str:
    if intervalo <= 1:
        return "novo"
    if intervalo <= 7:
        return "aprendendo"
    if intervalo <= 21:
        return "revisao"
    return "dominado"
