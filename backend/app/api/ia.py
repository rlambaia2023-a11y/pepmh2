from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from app.services.medgemma import gerar_resposta
from app.api.auth import ROLES_CLINICOS, get_usuario_atual, require_clinico
from app.prompts.soap_go import (
    SYSTEM_GO, prompt_soap, prompt_ig_dpp, prompt_risco_pe
)

router = APIRouter()


# ── SOAP ──────────────────────────────────────────────────────────────────────

class SoapRequest(BaseModel):
    texto_livre: str
    tipo_consulta: str = "ginecologica"
    historico: Optional[dict] = None


class SoapResponse(BaseModel):
    soap: str
    fonte: str  # gemini | unavailable


@router.post("/soap", response_model=SoapResponse)
async def gerar_soap(req: SoapRequest, usuario=Depends(require_clinico)):
    if not req.texto_livre.strip():
        raise HTTPException(400, "texto_livre não pode estar vazio.")
    prompt = prompt_soap(req.texto_livre, req.tipo_consulta, req.historico)
    soap, fonte = await gerar_resposta(prompt, SYSTEM_GO)
    return SoapResponse(soap=soap, fonte=fonte)


# ── IDADE GESTACIONAL / DPP ───────────────────────────────────────────────────

class IgRequest(BaseModel):
    dum: Optional[str] = None
    usg_semanas: Optional[int] = None
    usg_dias: Optional[int] = None
    data_consulta: Optional[str] = None


@router.post("/ig-dpp")
async def calcular_ig(req: IgRequest, usuario=Depends(require_clinico)):
    prompt = prompt_ig_dpp(req.dum, req.usg_semanas, req.usg_dias, req.data_consulta)
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_GO)
    return {"resultado": resultado, "fonte": fonte}


# ── RISCO PRÉ-ECLÂMPSIA ───────────────────────────────────────────────────────

class RiscoPERequest(BaseModel):
    dados: dict


@router.post("/risco-pe")
async def avaliar_risco_pe(req: RiscoPERequest, usuario=Depends(require_clinico)):
    prompt = prompt_risco_pe(req.dados)
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_GO)
    return {"resultado": resultado, "fonte": fonte}


# ── DIAGNÓSTICO DIFERENCIAL ───────────────────────────────────────────────────

class DiagRequest(BaseModel):
    descricao: str
    area: str = "ginecologia"  # ginecologia | obstetrica | oncologia


@router.post("/diagnostico-diferencial")
async def diagnostico_diferencial(req: DiagRequest, usuario=Depends(require_clinico)):
    if not req.descricao.strip():
        raise HTTPException(400, "Descreva o caso clínico.")
    prompt = f"""Área: {req.area.upper()}

Caso clínico:
{req.descricao}

Liste os 5 principais diagnósticos diferenciais em ordem de probabilidade.
Para cada um: justificativa, exames confirmatórios e conduta inicial.
"""
    resultado, fonte = await gerar_resposta(prompt, SYSTEM_GO)
    return {"resultado": resultado, "fonte": fonte}


# ── PAINEL DA PÁGINA INICIAL ──────────────────────────────────────────────────

@router.get("/painel")
async def painel_inicio(usuario=Depends(get_usuario_atual)):
    """Números reais para a página inicial (sem chamar a IA)."""
    import os
    from app.services.db import get_pool
    provedores = ["Gemini"] if os.getenv("GOOGLE_API_KEY") else []
    out = {"ia_ativa": bool(provedores), "ia_provedores": provedores, "tego_questoes": None, "prenatal_ativos": None}
    pool = await get_pool()
    if not pool:
        return out
    try:
        out["tego_questoes"] = await pool.fetchval("SELECT COUNT(*) FROM tego_questoes")
    except Exception:
        pass
    if usuario["role"] not in ROLES_CLINICOS:      # aluno e mentor não recebem número clínico
        return out
    try:
        out["prenatal_ativos"] = await pool.fetchval(
            """SELECT COUNT(DISTINCT COALESCE(paciente_id::text, NULLIF(lower(trim(paciente_nome)), ''), id::text))
               FROM consultas_prenatal_usuario
               WHERE usuario_id = $1 AND data_consulta > NOW() - INTERVAL '60 days'""", usuario["id"])
    except Exception:
        pass
    return out
