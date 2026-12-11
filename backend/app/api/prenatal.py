import logging
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import date

from app.services.prenatal import (
    calcular_ig_dum, calcular_ig_usg, ig_adotada,
    gerar_alertas, diagnosticar_dmg,
)
from app.services.medgemma import gerar_resposta
from app.services.db import get_pool
from app.prompts.prenatal_go import (
    SYSTEM_PRENATAL,
    prompt_consulta_prenatal,
    prompt_ig_dpp_detalhado,
    prompt_exames_trimestre,
    prompt_interpretar_usg,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# ── IG / DPP ─────────────────────────────────────────────────────────────────

class IgRequest(BaseModel):
    dum: Optional[str] = None           # YYYY-MM-DD
    usg_semanas: Optional[int] = None
    usg_dias: Optional[int] = None
    data_usg: Optional[str] = None      # YYYY-MM-DD
    data_consulta: Optional[str] = None # YYYY-MM-DD (padrão: hoje)


@router.post("/ig-dpp")
async def calcular_ig(req: IgRequest):
    hoje = date.fromisoformat(req.data_consulta) if req.data_consulta else date.today()

    ig_dum = None
    if req.dum:
        ig_dum = calcular_ig_dum(date.fromisoformat(req.dum), hoje)

    ig_usg = None
    if req.usg_semanas is not None and req.data_usg:
        ig_usg = calcular_ig_usg(
            req.usg_semanas,
            req.usg_dias or 0,
            date.fromisoformat(req.data_usg),
            hoje,
        )

    adotada, justificativa = ig_adotada(ig_dum, ig_usg)

    # Texto explicativo da IA
    prompt = prompt_ig_dpp_detalhado(
        req.dum, req.usg_semanas, req.usg_dias, req.data_usg,
        hoje.isoformat(),
    )
    explicacao, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)

    return {
        "ig_adotada": {
            "semanas": adotada.semanas,
            "dias": adotada.dias,
            "descricao": adotada.descricao,
            "trimestre": adotada.trimestre,
            "trimestre_descricao": adotada.trimestre_descricao,
            "dpp": adotada.dpp.isoformat(),
        },
        "justificativa": justificativa,
        "ig_dum": {"semanas": ig_dum.semanas, "dias": ig_dum.dias, "dpp": ig_dum.dpp.isoformat()} if ig_dum else None,
        "ig_usg": {"semanas": ig_usg.semanas, "dias": ig_usg.dias, "dpp": ig_usg.dpp.isoformat()} if ig_usg else None,
        "explicacao_ia": explicacao,
        "fonte": fonte,
    }


# ── CONSULTA PRÉ-NATAL (SOAP + alertas) ──────────────────────────────────────

class ConsultaRequest(BaseModel):
    texto_livre: str
    ig_semanas: int
    ig_dias: int = 0
    historico: dict = {}
    # Vitais
    pa_sistolica: Optional[int] = None
    pa_diastolica: Optional[int] = None
    peso_atual: Optional[float] = None
    peso_anterior: Optional[float] = None
    bcf: Optional[int] = None
    movimentacao: Optional[str] = None
    altura_uterina: Optional[int] = None
    edema: Optional[str] = None
    # Lab
    hb: Optional[float] = None
    glicemia_jejum: Optional[float] = None
    ttgo_2h: Optional[float] = None
    tsh: Optional[float] = None
    proteinuria: Optional[float] = None
    # USG
    ila: Optional[float] = None
    colo_mm: Optional[int] = None


@router.post("/consulta")
async def registrar_consulta(req: ConsultaRequest):
    from app.services.prenatal import IdadeGestacional
    from datetime import date, timedelta

    ig = IdadeGestacional(
        semanas=req.ig_semanas,
        dias=req.ig_dias,
        metodo="informado",
        dpp=date.today() + timedelta(days=(280 - req.ig_semanas * 7 - req.ig_dias)),
    )

    alertas = gerar_alertas(
        ig=ig,
        pa_sistolica=req.pa_sistolica,
        pa_diastolica=req.pa_diastolica,
        peso_atual=req.peso_atual,
        peso_anterior=req.peso_anterior,
        bcf=req.bcf,
        movimentacao=req.movimentacao,
        altura_uterina=req.altura_uterina,
        edema=req.edema,
        hb=req.hb,
        glicemia_jejum=req.glicemia_jejum,
        ttgo_2h=req.ttgo_2h,
        tsh=req.tsh,
        proteinuria=req.proteinuria,
        ila=req.ila,
        colo_mm=req.colo_mm,
    )

    prompt = prompt_consulta_prenatal(
        texto_livre=req.texto_livre,
        ig=ig.descricao,
        trimestre=ig.trimestre,
        historico=req.historico,
        alertas=[{"nivel": a.nivel, "mensagem": a.mensagem, "conduta": a.conduta} for a in alertas],
    )

    soap, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)

    # Persiste em consultas_prenatal se banco disponível
    consulta_id = None
    pool = await get_pool()
    if pool:
        try:
            row = await pool.fetchrow(
                """
                INSERT INTO consultas_prenatal
                  (ig_semanas, ig_dias, peso_kg, pa_sistolica, pa_diastolica, fc,
                   bcf, movimentacao, altura_uterina_cm, edema,
                   texto_livre, soap_subjetivo, soap_objetivo, soap_avaliacao, soap_plano,
                   alertas, ia_fonte)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
                RETURNING id
                """,
                req.ig_semanas, req.ig_dias,
                req.peso_atual, req.pa_sistolica, req.pa_diastolica, None,
                req.bcf, req.movimentacao, req.altura_uterina, req.edema,
                req.texto_livre,
                None, None, None, soap,
                str([{"nivel": a.nivel, "mensagem": a.mensagem} for a in alertas]),
                fonte,
            )
            consulta_id = str(row["id"])
        except Exception as exc:
            logger.warning("Consulta pré-natal não persistida: %s", exc)

    return {
        "soap": soap,
        "alertas": [{"nivel": a.nivel, "mensagem": a.mensagem, "conduta": a.conduta} for a in alertas],
        "ig": {"semanas": ig.semanas, "dias": ig.dias, "trimestre": ig.trimestre},
        "fonte": fonte,
        **({"consulta_id": consulta_id} if consulta_id else {}),
    }


# ── EXAMES POR TRIMESTRE ──────────────────────────────────────────────────────

class ExamesRequest(BaseModel):
    ig_semanas: int
    historico: dict = {}


@router.post("/exames-indicados")
async def exames_indicados(req: ExamesRequest):
    prompt = prompt_exames_trimestre(req.ig_semanas, req.historico)
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)
    return {"resultado": resultado, "fonte": fonte}


# ── INTERPRETAR USG ───────────────────────────────────────────────────────────

class UsgRequest(BaseModel):
    dados: dict
    ig_atual: str


@router.post("/interpretar-usg")
async def interpretar_usg(req: UsgRequest):
    prompt = prompt_interpretar_usg(req.dados, req.ig_atual)
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)
    return {"resultado": resultado, "fonte": fonte}


# ── DIAGNÓSTICO DMG ───────────────────────────────────────────────────────────

class DmgRequest(BaseModel):
    glicemia_jejum: Optional[float] = None
    ttgo_1h: Optional[float] = None
    ttgo_2h: Optional[float] = None


@router.post("/dmg")
async def avaliar_dmg(req: DmgRequest):
    resultado = diagnosticar_dmg(req.glicemia_jejum, req.ttgo_1h, req.ttgo_2h)
    return resultado
