"""
Lógica clínica do pré-natal: cálculo de IG, DPP, alertas e condutas.
Baseado em protocolos FEBRASGO e MS Brasil (2022).
"""
from datetime import date, timedelta
from dataclasses import dataclass, field
from typing import Optional

from app.services.datas import hoje_br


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
    ref = data_consulta or hoje_br()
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
    ref = data_consulta or hoje_br()
    dias_desde_usg = (ref - data_usg).days
    total = usg_semanas * 7 + usg_dias + dias_desde_usg
    semanas, dias = divmod(total, 7)
    # DPP pela USG: 280 dias - dias já passados desde a USG
    dpp = data_usg + timedelta(days=(280 - (usg_semanas * 7 + usg_dias)))
    return IdadeGestacional(semanas=semanas, dias=dias, metodo="USG", dpp=dpp)


def limite_redatacao(ig_usg_no_exame_dias: int) -> int:
    """
    Diferença máxima (dias) entre DUM e USG antes de redatar, pela IG NA DATA DO EXAME
    (ACOG/AIUM/SMFM, Committee Opinion 700, 2017):
      < 9s0d → 5 · 9s0d–13s6d → 7 · 14s0d–15s6d → 7 · 16s0d–21s6d → 10 · 22s0d–27s6d → 14 · ≥ 28s → 21
    """
    sem = ig_usg_no_exame_dias // 7
    if sem < 9:
        return 5
    if sem < 16:
        return 7
    if sem < 22:
        return 10
    if sem < 28:
        return 14
    return 21


def ig_adotada(
    ig_dum: IdadeGestacional | None,
    ig_usg: IdadeGestacional | None,
    ig_usg_no_exame_dias: int | None = None,
) -> tuple[IdadeGestacional, str]:
    """
    Escolhe a IG de referência. A discrepância é avaliada pela IG que a USG tinha
    no dia do exame (não pela IG de hoje), conforme a tabela de limite_redatacao().
    """
    if ig_dum is None and ig_usg is None:
        raise ValueError("Informe a DUM ou os dados da ultrassonografia.")
    if ig_dum is None:
        no_exame = ig_usg_no_exame_dias if ig_usg_no_exame_dias is not None else ig_usg.total_dias
        aviso = (" Atenção: primeira USG com 22 semanas ou mais — datação subótima; interprete com cautela."
                 if no_exame >= 22 * 7 else "")
        return ig_usg, f"USG (DUM não informada).{aviso}"
    if ig_usg is None:
        return ig_dum, "DUM (USG não disponível)"

    diff = abs(ig_dum.total_dias - ig_usg.total_dias)
    no_exame = ig_usg_no_exame_dias if ig_usg_no_exame_dias is not None else ig_usg.total_dias
    limite = limite_redatacao(no_exame)
    sem_ex, dia_ex = divmod(no_exame, 7)
    aviso = ""
    if no_exame >= 22 * 7:
        aviso = " Atenção: primeira USG com 22 semanas ou mais — datação subótima; interprete com cautela."

    if diff > limite:
        return ig_usg, (f"USG: diferença de {diff} dias em relação à DUM é maior que o limite de {limite} dias "
                        f"para USG feita com {sem_ex}s{dia_ex}d.{aviso}")
    return ig_dum, (f"DUM: a USG ({sem_ex}s{dia_ex}d no exame) confirma a DUM "
                    f"(diferença de {diff} dias, limite de {limite}).{aviso}")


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
    semanas_desde_ultima: float | None = None,
    ttgo_1h: float | None = None,
) -> list[Alerta]:
    alertas: list[Alerta] = []

    # ── PA ──────────────────────────────────
    if pa_sistolica and pa_diastolica:
        if pa_sistolica >= 160 or pa_diastolica >= 110:
            alertas.append(Alerta(
                nivel="URGENTE",
                mensagem=f"⚠️ HIPERTENSÃO GRAVE: PA {pa_sistolica}/{pa_diastolica} mmHg",
                conduta="Confirmar a medida em 15 min. Anti-hipertensivo de ação rápida (ex.: hidralazina 5 mg EV). "
                        "Avaliar sinais de gravidade e sulfato de magnésio. Internar.",
            ))
        elif pa_sistolica >= 140 or pa_diastolica >= 90:
            if ig.semanas < 20:
                msg = (f"⚠️ HIPERTENSÃO antes de 20 semanas: PA {pa_sistolica}/{pa_diastolica} mmHg "
                       "— considerar hipertensão arterial crônica")
            else:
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
        # O ganho é avaliado por semana: sem o intervalo, assume o retorno usual de 4 semanas
        semanas = semanas_desde_ultima if semanas_desde_ultima and semanas_desde_ultima > 0 else 4
        por_semana = ganho / semanas
        if por_semana > 1.0:
            alertas.append(Alerta(
                nivel="URGENTE" if pa_sistolica and pa_sistolica >= 140 else "ATENCAO",
                mensagem=f"⚠️ Ganho de peso abrupto: +{ganho:.1f} kg em {semanas:g} semana(s) (~{por_semana:.1f} kg/semana)",
                conduta="Pesquisar edema generalizado, PA e proteinúria (rastrear pré-eclâmpsia).",
            ))
        elif por_semana > 0.5:
            alertas.append(Alerta(
                nivel="ATENCAO",
                mensagem=f"⚠️ Ganho de peso acima do esperado: ~{por_semana:.1f} kg/semana",
                conduta="Rever orientação nutricional conforme IMC pré-gestacional. Avaliar edema e PA.",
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
    if colo_mm is not None and 24 <= ig.semanas < 34 and colo_mm <= 25:
        alertas.append(Alerta(
            nivel="ATENCAO",
            mensagem=f"⚠️ Colo curto após 24 semanas: {colo_mm}mm com {ig.descricao}",
            conduta="Risco aumentado de parto prematuro: avaliar sinais de trabalho de parto, "
                    "corticoide antenatal e encaminhamento conforme protocolo.",
        ))
    if colo_mm is not None and ig.semanas < 24:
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
    # Critérios OPAS/MS/FEBRASGO/SBD (2016)
    if glicemia_jejum is not None and glicemia_jejum >= 126:
        alertas.append(Alerta(
            nivel="URGENTE",
            mensagem=f"⚠️ DIABETES DIAGNOSTICADO NA GESTAÇÃO: glicemia de jejum {glicemia_jejum} mg/dL (≥126)",
            conduta="Encaminhar para pré-natal de alto risco. Iniciar automonitoramento; avaliar insulinoterapia.",
        ))
    elif glicemia_jejum is not None and glicemia_jejum >= 92:
        alertas.append(Alerta(
            nivel="ATENCAO",
            mensagem=f"⚠️ DIABETES GESTACIONAL: glicemia de jejum {glicemia_jejum} mg/dL (92–125)",
            conduta="Diagnóstico de DMG (não precisa de TTGO). Dieta, atividade física e automonitoramento glicêmico. "
                    "Metas: jejum <95, 1h pós <140, 2h pós <120 mg/dL.",
        ))
    if ttgo_2h is not None and ttgo_2h >= 200:
        alertas.append(Alerta(
            nivel="URGENTE",
            mensagem=f"⚠️ DIABETES DIAGNOSTICADO NA GESTAÇÃO: TTGO 2h = {ttgo_2h} mg/dL (≥200)",
            conduta="Encaminhar para pré-natal de alto risco. Automonitoramento; avaliar insulinoterapia.",
        ))
    elif (ttgo_2h is not None and ttgo_2h >= 153) or (ttgo_1h is not None and ttgo_1h >= 180):
        valores = []
        if ttgo_1h is not None and ttgo_1h >= 180:
            valores.append(f"1h = {ttgo_1h}")
        if ttgo_2h is not None and ttgo_2h >= 153:
            valores.append(f"2h = {ttgo_2h}")
        alertas.append(Alerta(
            nivel="ATENCAO",
            mensagem=f"⚠️ DIABETES GESTACIONAL pelo TTGO 75 g: {', '.join(valores)} mg/dL",
            conduta="Dieta, atividade física e automonitoramento glicêmico. Metas: jejum <95, 1h pós <140, 2h pós <120 mg/dL.",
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
    if glicemia_jejum is None and ttgo_1h is None and ttgo_2h is None:
        return {"diagnostico": "Exame não realizado", "criterio": None}

    if (glicemia_jejum is not None and glicemia_jejum >= 126) or (ttgo_2h and ttgo_2h >= 200):
        return {
            "diagnostico": "DIABETES MELLITUS",
            "criterio": "Critério OMS: glicemia ≥126 em jejum ou ≥200 no TTGO 2h",
            "conduta": "Encaminhar endocrinologia. Insulinoterapia se necessário.",
        }

    criterios_dmg = []
    if glicemia_jejum is not None and glicemia_jejum >= 92:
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
