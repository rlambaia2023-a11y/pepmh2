"""
Cronograma semanal de estudos — montado a partir do desempenho real do aluno.

Regras (determinísticas, sem IA, para ser rápido e previsível):
- prioridade da área = peso na prova × fraqueza (áreas nunca estudadas e com acerto < 60% sobem)
- blocos de 60 min de "teoria + questões" distribuídos pelas horas livres de cada dia
- 15 min diários de flashcards em todo dia com estudo
- 1 bloco semanal de revisão dos erros
- simulado completo (4 h) no dia mais livre: toda semana nos últimos 60 dias antes da prova,
  em semanas alternadas antes disso; se nenhum dia tem 4 h, meio simulado (2 h)
"""
import uuid
from datetime import date, timedelta
from typing import Any, Optional

from app.services.simulado import TOPICOS
from app.services.tego import AREAS_TEGO, DISTRIBUICAO_TEGO

DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"]
NOMES_DIAS = {"seg": "Segunda", "ter": "Terça", "qua": "Quarta", "qui": "Quinta",
              "sex": "Sexta", "sab": "Sábado", "dom": "Domingo"}
HORAS_PADRAO = {"seg": 2, "ter": 2, "qua": 2, "qui": 2, "sex": 2, "sab": 4, "dom": 0}
QUESTOES_POR_HORA = 20


def segunda_da_semana(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _prioridades(por_area: list[dict]) -> list[tuple[int, float]]:
    """(area_id, peso) — quanto maior o peso, mais horas a área recebe na semana."""
    pesos = []
    for a in por_area:
        base = DISTRIBUICAO_TEGO.get(a["area_id"], 2)
        if not a["total"]:
            fator = 1.6                                   # nunca estudada
        elif a["taxa"] is None:
            fator = 1.3
        else:
            fator = 0.4 + max(0.0, (100 - a["taxa"]) / 100) * 1.6   # 40%→1.36 · 90%→0.56
            if a["taxa"] < 60:
                fator += 0.4                                  # abaixo do mínimo da prova
        pesos.append((a["area_id"], base * fator))
    return sorted(pesos, key=lambda x: x[1], reverse=True)


def _sequencia_de_areas(prioridades: list[tuple[int, float]], n: int) -> list[int]:
    """Distribui n blocos entre as áreas pelo peso (método do maior resto), alternando áreas."""
    soma = sum(p for _, p in prioridades) or 1
    exato = {a: n * p / soma for a, p in prioridades}
    cota = {a: int(v) for a, v in exato.items()}
    for a in sorted(exato, key=lambda x: exato[x] - cota[x], reverse=True)[: n - sum(cota.values())]:
        cota[a] += 1
    seq: list[int] = []
    while len(seq) < n:
        for a, _ in prioridades:
            if cota.get(a, 0) > 0 and (not seq or seq[-1] != a or len([x for x in cota.values() if x]) == 1):
                seq.append(a)
                cota[a] -= 1
                if len(seq) == n:
                    break
    return seq


def gerar_plano(semana_inicio: date, horas: dict[str, float], por_area: list[dict],
                dias_ate_prova: Optional[int], flashcards_pendentes: int = 0) -> dict[str, Any]:
    horas = {d: max(0.0, min(14.0, float(horas.get(d, 0) or 0))) for d in DIAS}
    minutos = {d: int(round(horas[d] * 60)) for d in DIAS}
    tarefas: list[dict[str, Any]] = []

    def add(dia: str, tipo: str, titulo: str, descricao: str, mins: int, acao: str, area_id: Optional[int] = None):
        tarefas.append({
            "id": uuid.uuid4().hex[:12], "dia": dia,
            "data": (semana_inicio + timedelta(days=DIAS.index(dia))).isoformat(),
            "tipo": tipo, "titulo": titulo, "descricao": descricao, "minutos": mins,
            "acao": acao, "area_id": area_id, "concluida": False,
        })
        minutos[dia] -= mins

    dias_estudo = [d for d in DIAS if minutos[d] >= 30]
    if not dias_estudo:
        return {"tarefas": [], "resumo": {"horas_semana": 0, "aviso": "Informe pelo menos 30 minutos em algum dia."}}

    # 1) Simulado completo (ou meio simulado) no dia mais livre
    semana_iso = semana_inicio.isocalendar()[1]
    reta_final = dias_ate_prova is not None and 0 <= dias_ate_prova <= 60
    if reta_final or semana_iso % 2 == 0:
        dia_livre = max(dias_estudo, key=lambda d: (minutos[d], DIAS.index(d)))
        if minutos[dia_livre] >= 240:
            add(dia_livre, "simulado", "Simulado completo TEGO (120 questões)",
                "Dois blocos de 2 h: 60 de Ginecologia e 60 de Obstetrícia, como na prova. Depois, revise os erros.",
                240, "simulado")
        elif minutos[dia_livre] >= 120:
            add(dia_livre, "simulado", "Meio simulado (60 questões, 2 h)",
                "Faça um bloco do simulado completo no tempo da prova.", 120, "simulado")

    # 2) Flashcards diários
    for d in dias_estudo:
        if minutos[d] >= 30:
            desc = (f"Você tem {flashcards_pendentes} cartões pendentes." if flashcards_pendentes and d == dias_estudo[0]
                    else "Revise os cartões do dia na aba Flashcards.")
            add(d, "flashcards", "Revisão de flashcards", desc, 15, "flashcards")

    # 3) Revisão de erros no último dia com estudo
    ultimo = [d for d in dias_estudo if minutos[d] >= 45]
    if ultimo:
        add(ultimo[-1], "revisao", "Revisão dos erros da semana",
            "Releia as explicações das questões erradas (Histórico → Linha do tempo) e refaça as que ainda gerarem dúvida.",
            45, "historico")

    # 4) Blocos de teoria + questões, pelas prioridades
    blocos_por_dia = {d: minutos[d] // 60 for d in DIAS}
    resto = {d: minutos[d] - 60 * blocos_por_dia[d] for d in DIAS}
    total_blocos = sum(blocos_por_dia.values())
    prioridades = _prioridades(por_area)
    seq = _sequencia_de_areas(prioridades, total_blocos) if total_blocos else []
    giro_topico: dict[int, int] = {}
    i = 0
    for d in DIAS:
        for _ in range(blocos_por_dia[d]):
            area = seq[i]; i += 1
            temas = TOPICOS.get(area, [AREAS_TEGO[area]])
            k = giro_topico.get(area, (semana_iso * 3) % len(temas))
            tema = temas[k % len(temas)]
            giro_topico[area] = k + 1
            add(d, "estudo", f"{AREAS_TEGO[area]}: {tema}",
                f"Leia o resumo do tema (aba Resumos) e resolva {QUESTOES_POR_HORA} questões no Simulado.",
                60, "estudo", area)
        if resto[d] >= 30:
            add(d, "questoes", "Questões rápidas", f"Resolva {resto[d] // 3} questões de áreas variadas.",
                resto[d], "questoes")

    ordem = {"simulado": 0, "flashcards": 1, "estudo": 2, "questoes": 3, "revisao": 4}
    tarefas.sort(key=lambda t: (t["data"], ordem.get(t["tipo"], 9)))
    foco = [AREAS_TEGO[a] for a, _ in prioridades[:3]]
    return {
        "tarefas": tarefas,
        "resumo": {
            "horas_semana": round(sum(horas.values()), 1),
            "questoes_previstas": sum(QUESTOES_POR_HORA for t in tarefas if t["tipo"] == "estudo")
                                  + sum(120 if t["minutos"] == 240 else 60 for t in tarefas if t["tipo"] == "simulado"),
            "areas_foco": foco,
            "reta_final": reta_final,
        },
    }
