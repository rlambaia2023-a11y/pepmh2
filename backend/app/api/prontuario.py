from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

router = APIRouter()


class ProntuarioCreate(BaseModel):
    paciente_id: str
    tipo: str
    texto_livre: str
    # Vitais (opcionais)
    pa_sistolica: Optional[int] = None
    pa_diastolica: Optional[int] = None
    fc: Optional[int] = None
    peso_kg: Optional[float] = None
    spo2: Optional[int] = None
    # Dados obstétricos (pré-natal)
    dum: Optional[str] = None
    ig_semanas: Optional[int] = None
    ig_dias: Optional[int] = None


@router.post("/criar")
async def criar_prontuario(dados: ProntuarioCreate):
    # Integração com banco via Supabase/asyncpg (a implementar com env vars)
    return {
        "status": "recebido",
        "paciente_id": dados.paciente_id,
        "tipo": dados.tipo,
        "timestamp": datetime.utcnow().isoformat(),
        "proximo_passo": "POST /api/ia/soap para gerar SOAP",
    }


@router.get("/{prontuario_id}")
async def buscar_prontuario(prontuario_id: str):
    return {"id": prontuario_id, "status": "endpoint ativo — conectar ao banco"}
