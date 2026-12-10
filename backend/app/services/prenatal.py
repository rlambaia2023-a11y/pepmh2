"""
Lógica clínica do pré-natal: cálculo de IG, DPP, alertas e condutas.
Baseado em protocolos FEBRASGO e MS Brasil (2022).
"""
from datetime import date, timedelta
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class IdadeGestacional:
    semanas: int
    dias: int
    metodo: str
    dpp: date

    @property
    def total_dias(self) -> int:
        return self.semanas * 7 + self.dias

    @property
    def trimestre(self) -> int:
        if self.semanas <= 13:
            return 1
        if self.semanas <= 27:
            return 2
        return 3

    @property
    def descricao(self) -> str:
        return f"{self.semanas}s{self.dias}d ({self.metodo})"

    @property
    def trimestre_descricao(self) -> str:
        return f"{self.trimestre}º trimestre"


def calcular_ig_dum(dum: date, data_consulta: date | None = None) -> IdadeGestacional:
    ref = data_consulta or date.today()
    delta = (ref - dum).days
    semanas, dias = divmod(delta, 7)
    dpp = dum + timedelta(days=280)
    return IdadeGestacional(semanas=semanas, dias=dias, metodo="DUM", dpp=dpp)


def calcular_ig_usg(
    usg_semanas: int,
    usg_dias: int,
    data_usg: date,
    data_consulta: date | None = None,
) -> IdadeGestacional:
    ref = data_consulta or date.today()
    dias_desde_usg = (ref - data_usg).days
    total = usg_semanas * 7 + usg_dias + dias_desde_usg
    semanas, dias = divmod(total, 7)
    # DPP pela USG: 280 dias - dias já passados desde a USG
    dpp = data_usg + timedelta(days=(280 - (usg_semanas * 7 + usg_dias)))
    return IdadeGestacional(semanas=semanas, dias=dias, metodo="USG", dpp=dpp)


def ig_adotada(
    ig_dum: IdadeGestacional | None,
    ig_usg: IdadeGestacional | None,
) -> tuple[IdadeGestacional, str]:
    """
    Critério FEBRASGO de adoção de IG:
    - Apenas DUM disponível → usa DUM
    - USG < 14s: diferença > 7 dias → adota USG
    - USG 14-20s: diferença > 10 dias → adota USG
    - USG > 20s: diferença > 14 dias → adota USG
    - Dentro do limite de concordância → adota DUM
    """
    if ig_dum is None and ig_usg is None:
        raise ValueError("Informe DUM ou USG.")
    if ig_dum is None:
        return ig_usg, "USG (DUM não informada)"
    if ig_usg is None:
        return ig_dum, "DUM (USG não disponível)"

    diff = abs(ig_dum.total_dias - ig_usg.total_dias)

    if ig_usg.semanas < 14:
        limite = 7
    elif ig_usg.semanas < 20:
        limite = 10
    else:
        limite = 14

    if diff > limite:
        return ig_usg, f"USG (discordância de {diff}d > {limite}d permitidos)"
    return ig_dum, f"DUM (USG concorda, diff={diff}d)"


# ─────────────────────────────────────────
# ALERTAS AUTOMÁTICOS
# ─────────────────────────────────────────

@dataclass
class Alerta:
    nivel: str  # URGENTE | ATENCAO | INFO
    mensagem: str
    conduta: str


def gerar_alertas(
    ig: IdadeGestacional,
    pa_sistolica: int | None = None,
    pa_diastolica: int | None = None,
    peso_atual: float | None = None,
    peso_anterior: float | None = None,
    altura_uterina: int | None = None,
    bcf: int | None = None,
    ila: float | None = None,
    colo_mm: int | None = None,
    proteinuria: float | None = None,
    hb: float | None = None,
    glicemia_jejum: float | None = None,
    ttgo_2h: float | None = None,
    movimentacao: str | None = None,
    edema: str | None = None,
    tsh: float | None = None,
) -> list[Alerta]:
    alertas: list[Alerta] = []

    # ── PA ──────────────────────────────────
    if pa_sistolica and pa_diastolica:
        if pa_sistolica >= 160 or pa_diastolica >= 110:
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=f"⚠️ CRISE HIPERTENSIVA: PA {pa_sistolica}/{pa_diastolica} mmHg",
                conduta="Anti-hipertensivo EV imediato (Hidralazina 5mg EV ou Labetalol). Internar.",
            ))
        elif pa_sistolica >= 140 or pa_diastolica >= 90:
            msg = f"⚠️ HIPERTENSÃO GESTACIONAL/PE: PA {pa_sistolica}/{pa_diastolica} mmHg"
            if proteinuria and proteinuria >= 300:
                msg = f"⚠️ PRÉ-ECLÂMPSIA PROVÁVEL: PA {pa_sistolica}/{pa_diastolica} + proteinúria {proteinuria:.0f}mg/24h"
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=msg,
                conduta="Solicitar: proteinúria 24h, hemograma, creatinina, TGO/TGP, ácido úrico, LDH. Avaliar internação.",
            ))

    # ── GANHO DE PESO ───────────────────────
    if peso_atual and peso_anterior:
        ganho = peso_atual - peso_anterior
        if ganho > 0.5:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ Ganho de peso rápido: +{ganho:.1f}kg desde última consulta",
                conduta="Avaliar edema, proteinúria e PA. Orientar dieta.",
            ))

    # ── BCF ─────────────────────────────────
    if bcf is not None:
        if bcf < 110:
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=f"⚠️ BRADICARDIA FETAL: BCF {bcf} bpm",
                conduta="CTG imediata. Avaliação obstétrica urgente.",
            ))
        elif bcf > 160:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ Taquicardia fetal: BCF {bcf} bpm",
                conduta="Descartar febre materna, corioamnionite, sofrimento fetal.",
            ))

    # ── MOVIMENTAÇÃO FETAL ──────────────────
    if movimentacao == "ausente" and ig.semanas >= 24:
        alertas.append(Alerta(
            nivel="URGENTE",
            mensagem="⚠️ AUSÊNCIA DE MOVIMENTOS FETAIS relatada",
            conduta="CTG imediata + perfil biofísico fetal. Não dispensar sem vitalidade confirmada.",
        ))

    # ── ILA ─────────────────────────────────
    if ila is not None:
        if ila < 5:
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=f"⚠️ OLIGODRÂMNIO: ILA {ila}cm",
                conduta="Doppler + perfil biofísico. Internar se < 2cm. Avaliar RCIU, RPMO.",
            ))
        elif ila > 24:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ Polidrâmnio: ILA {ila}cm",
                conduta="Rastrear DMG (TTGO), malformações fetais, gemelaridade.",
            ))

    # ── COLO UTERINO ────────────────────────
    if colo_mm is not None and ig.semanas < 34:
        if colo_mm <= 15:
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=f"⚠️ COLO MUITO CURTO: {colo_mm}mm com {ig.descricao}",
                conduta="Cerclagem (avaliar critérios). Progesterona vaginal 200mg/dia. Repouso relativo.",
            ))
        elif colo_mm <= 25:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ Colo curto: {colo_mm}mm com {ig.descricao}",
                conduta="Progesterona vaginal 200mg/dia. Ultrassom seriado a cada 2 semanas.",
            ))

    # ── ANEMIA ──────────────────────────────
    if hb is not None:
        if hb < 7:
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=f"⚠️ ANEMIA GRAVE: Hb {hb} g/dL",
                conduta="Sulfato ferroso EV ou transfusão (Hb<7). Investigar causa.",
            ))
        elif hb < 11:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ Anemia: Hb {hb} g/dL",
                conduta="Sulfato ferroso 300mg/dia VO. Repetir hemograma em 30 dias.",
            ))

    # ── DMG ─────────────────────────────────
    if glicemia_jejum and glicemia_jejum >= 92:
        alertas.append(Alerta(
            nivel="ATENCAO",
            mensagem=f"⚠️ Glicemia de jejum alterada: {glicemia_jejum} mg/dL",
            conduta="Solicitar TTGO 75g se ainda não realizado. Orientação nutricional.",
        ))
    if ttgo_2h and ttgo_2h >= 153:
        alertas.append(Alerta(
            nivel="URGENTE",
            mensagem=f"⚠️ DMG CONFIRMADO: TTGO 2h = {ttgo_2h} mg/dL",
            conduta="Encaminhar para endocrinologia. Dieta + automonitoramento glicêmico. Meta: jejum <95, 2h pós <120.",
        ))

    # ── TSH ─────────────────────────────────
    if tsh is not None:
        if tsh > 4.0 and ig.trimestre == 1:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ TSH elevado no 1º trimestre: {tsh} mU/L",
                conduta="Solicitar T4 livre. Avaliar hipotireoidismo gestacional. Meta TSH: <2.5 no 1T.",
            ))

    # ── EXAMES PENDENTES POR IG ─────────────
    if ig.semanas >= 11 and ig.semanas <= 13:
        alertas.append(Alerta(
            nivel="INFO",
            mensagem="📋 IG 11-13+6: Rastreamento 1º trimestre",
            conduta="USG morfológica 1T + TN. PAPP-A + β-hCG livre + PlGF. Rastreamento PE (IP uterinas + PA média). Hemograma, tipagem, sorologias, TSH, urina.",
        ))

    if ig.semanas >= 20 and ig.semanas <= 24:
        alertas.append(Alerta(
            nivel="INFO",
            mensagem="📋 IG 20-24s: Morfológica 2º trimestre",
            conduta="USG morfológica 2T (20-24s). TTGO 75g (24-28s se não realizado antes).",
        ))

    if ig.semanas >= 24 and ig.semanas <= 28:
        alertas.append(Alerta(
            nivel="INFO",
            mensagem="📋 IG 24-28s: TTGO e hemograma",
            conduta="TTGO 75g (se não realizado). Hemograma. Coombs indireto (Rh negativo).",
        ))

    if ig.semanas >= 35 and ig.semanas <= 37:
        alertas.append(Alerta(
            nivel="INFO",
            mensagem="📋 IG 35-37s: Cultura de Streptococcus B",
            conduta="Swab vaginal + anal para Strep B (35-37s). Avaliar via de parto. NST/CTG.",
        ))

    if ig.semanas >= 41:
        alertas.append(Alerta(
            nivel="URGENTE",
            mensagem=f"⚠️ GESTAÇÃO PROLONGADA: {ig.descricao}",
            conduta="Avaliação de vitalidade fetal (NST + ILA + Doppler). Discutir indução do parto conforme protocolo FEBRASGO.",
        ))

    return alertas


# ─────────────────────────────────────────
# DIAGNÓSTICO DE DMG (HAPO/IADPSG)
# ─────────────────────────────────────────

def diagnosticar_dmg(
    glicemia_jejum: float | None = None,
    ttgo_1h: float | None = None,
    ttgo_2h: float | None = None,
) -> dict:
    """Critérios IADPSG/OMS 2013 adotados pelo MS Brasil."""
    if glicemia_jejum is None:
        return {"diagnostico": "Exame não realizado", "criterio": None}

    if glicemia_jejum >= 126 or (ttgo_2h and ttgo_2h >= 200):
        return {
            "diagnostico": "DIABETES MELLITUS",
            "criterio": "Critério OMS: glicemia ≥126 em jejum ou ≥200 no TTGO 2h",
            "conduta": "Encaminhar endocrinologia. Insulinoterapia se necessário.",
        }

    criterios_dmg = []
    if glicemia_jejum >= 92:
        criterios_dmg.append(f"Jejum {glicemia_jejum} ≥ 92 mg/dL")
    if ttgo_1h and ttgo_1h >= 180:
        criterios_dmg.append(f"1h {ttgo_1h} ≥ 180 mg/dL")
    if ttgo_2h and ttgo_2h >= 153:
        criterios_dmg.append(f"2h {ttgo_2h} ≥ 153 mg/dL")

    if criterios_dmg:
        return {
            "diagnostico": "DIABETES MELLITUS GESTACIONAL (DMG)",
            "criterio": " | ".join(criterios_dmg),
            "conduta": "Dieta + automonitoramento glicêmico. Meta: jejum <95, 1h <140, 2h <120 mg/dL.",
        }

    return {"diagnostico": "Normal", "criterio": "Nenhum critério de DMG preenchido"}
