import json
import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import date

from app.services.prenatal import (
    calcular_ig_dum, calcular_ig_usg, ig_adotada,
    gerar_alertas, diagnosticar_dmg,
)
from app.services.medgemma import gerar_resposta
from app.services.datas import data_br, hoje_br
from app.services.db import get_pool
from app.services.pacientes import resolver_paciente
from app.api.auth import get_usuario_atual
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
async def calcular_ig(req: IgRequest, usuario=Depends(get_usuario_atual)):
    def _data(valor, nome):
        try:
            return date.fromisoformat(valor)
        except (TypeError, ValueError):
            raise HTTPException(400, f"{nome} inválida. Use o formato AAAA-MM-DD.")

    hoje = _data(req.data_consulta, "Data da consulta") if req.data_consulta else hoje_br()

    ig_dum = None
    if req.dum:
        dum = _data(req.dum, "DUM")
        if dum > hoje:
            raise HTTPException(400, "A DUM não pode ser depois da data da consulta.")
        if (hoje - dum).days > 45 * 7:
            raise HTTPException(400, "A DUM informada dá mais de 45 semanas. Confira a data.")
        ig_dum = calcular_ig_dum(dum, hoje)

    ig_usg = None
    if req.usg_semanas is not None or req.data_usg:
        if req.usg_semanas is None or not req.data_usg:
            raise HTTPException(400, "Para usar a USG, informe a data do exame e a IG medida (semanas e dias).")
        if not (4 <= req.usg_semanas <= 42) or not (0 <= (req.usg_dias or 0) <= 6):
            raise HTTPException(400, "IG da USG fora do intervalo (semanas de 4 a 42, dias de 0 a 6).")
        data_usg = _data(req.data_usg, "Data da USG")
        if data_usg > hoje:
            raise HTTPException(400, "A data da USG não pode ser depois da data da consulta.")
        ig_usg = calcular_ig_usg(req.usg_semanas, req.usg_dias or 0, data_usg, hoje)

    if ig_dum is None and ig_usg is None:
        raise HTTPException(400, "Informe a DUM ou os dados da ultrassonografia.")
    usg_no_exame = req.usg_semanas * 7 + (req.usg_dias or 0) if ig_usg else None
    adotada, justificativa = ig_adotada(ig_dum, ig_usg, usg_no_exame)

    # Texto explicativo da IA
    prompt = prompt_ig_dpp_detalhado(
        data_br(dum) if req.dum else None, req.usg_semanas, req.usg_dias, data_br(data_usg) if ig_usg else None,
        data_br(hoje),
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
    paciente_nome: Optional[str] = None
    paciente_id: Optional[str] = None   # ficha em pacientes_usuario (opcional)
    semanas_desde_ultima: Optional[float] = None
    ttgo_1h: Optional[float] = None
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
async def registrar_consulta(req: ConsultaRequest, usuario=Depends(get_usuario_atual)):
    from app.services.prenatal import IdadeGestacional
    from datetime import timedelta

    if not req.texto_livre.strip():
        raise HTTPException(400, "Descreva a consulta no campo de texto.")
    if not (0 <= req.ig_semanas <= 45) or not (0 <= req.ig_dias <= 6):
        raise HTTPException(400, "IG inválida (semanas de 0 a 45, dias de 0 a 6).")

    # Confere a ficha antes de gastar IA: paciente de outro profissional é recusada aqui
    pool = await get_pool()
    pac_id, pac_nome = (await resolver_paciente(pool, usuario["id"], req.paciente_id, req.paciente_nome)
                        if pool else (None, None))

    ig = IdadeGestacional(
        semanas=req.ig_semanas,
        dias=req.ig_dias,
        metodo="informado",
        dpp=hoje_br() + timedelta(days=(280 - req.ig_semanas * 7 - req.ig_dias)),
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
        semanas_desde_ultima=req.semanas_desde_ultima,
        ttgo_1h=req.ttgo_1h,
    )

    prompt = prompt_consulta_prenatal(
        texto_livre=req.texto_livre,
        ig=ig.descricao,
        trimestre=ig.trimestre,
        historico=req.historico,
        alertas=[{"nivel": a.nivel, "mensagem": a.mensagem, "conduta": a.conduta} for a in alertas],
    )

    soap, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)

    # Persiste na tabela por usuário (cada médico só vê as próprias consultas)
    consulta_id = None
    if pool:
        try:
            row = await pool.fetchrow(
                """
                INSERT INTO consultas_prenatal_usuario
                  (usuario_id, paciente_nome, ig_semanas, ig_dias, peso_kg, pa_sistolica, pa_diastolica,
                   altura_uterina_cm, bcf, texto_livre, soap_plano, alertas, paciente_id)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13)
                RETURNING id
                """,
                usuario["id"], pac_nome, req.ig_semanas, req.ig_dias,
                req.peso_atual, req.pa_sistolica, req.pa_diastolica, req.altura_uterina, req.bcf,
                req.texto_livre, soap if fonte != "unavailable" else None,
                json.dumps([{"nivel": a.nivel, "mensagem": a.mensagem, "conduta": a.conduta} for a in alertas],
                           ensure_ascii=False),
                pac_id,
            )
            consulta_id = str(row["id"])
        except Exception as exc:
            logger.error("Consulta pré-natal não persistida: %s", exc)

    return {
        "soap": soap,
        "alertas": [{"nivel": a.nivel, "mensagem": a.mensagem, "conduta": a.conduta} for a in alertas],
        "ig": {"semanas": ig.semanas, "dias": ig.dias, "trimestre": ig.trimestre},
        "fonte": fonte,
        "gravada": consulta_id is not None,
        **({"consulta_id": consulta_id} if consulta_id else {}),
    }


# ── EXAMES POR TRIMESTRE ──────────────────────────────────────────────────────

class ExamesRequest(BaseModel):
    ig_semanas: int
    historico: dict = {}


@router.post("/exames-indicados")
async def exames_indicados(req: ExamesRequest, usuario=Depends(get_usuario_atual)):
    prompt = prompt_exames_trimestre(req.ig_semanas, req.historico)
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)
    return {"resultado": resultado, "fonte": fonte}


# ── INTERPRETAR USG ───────────────────────────────────────────────────────────

class UsgRequest(BaseModel):
    dados: dict
    ig_atual: str


@router.post("/interpretar-usg")
async def interpretar_usg(req: UsgRequest, usuario=Depends(get_usuario_atual)):
    prompt = prompt_interpretar_usg(req.dados, req.ig_atual)
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_PRENATAL)
    return {"resultado": resultado, "fonte": fonte}


# ── DIAGNÓSTICO DMG ───────────────────────────────────────────────────────────

class DmgRequest(BaseModel):
    glicemia_jejum: Optional[float] = None
    ttgo_1h: Optional[float] = None
    ttgo_2h: Optional[float] = None


@router.post("/dmg")
async def avaliar_dmg(req: DmgRequest, usuario=Depends(get_usuario_atual)):
    resultado = diagnosticar_dmg(req.glicemia_jejum, req.ttgo_1h, req.ttgo_2h)
    return resultado
