import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services.db import get_pool

logger = logging.getLogger(__name__)
router = APIRouter()

TIPOS_VALIDOS = {
    "ginecologica", "pre_natal", "pos_parto",
    "urgencia", "retorno", "oncologia", "reproducao_humana",
}


class ProntuarioCreate(BaseModel):
    paciente_id: str
    tipo: str
    texto_livre: str
    pa_sistolica: Optional[int] = None
    pa_diastolica: Optional[int] = None
    fc: Optional[int] = None
    peso_kg: Optional[float] = None
    spo2: Optional[int] = None
    dum: Optional[str] = None
    ig_semanas: Optional[int] = None
    ig_dias: Optional[int] = None


@router.post("/criar")
async def criar_prontuario(dados: ProntuarioCreate):
    tipo_norm = dados.tipo if dados.tipo in TIPOS_VALIDOS else "ginecologica"
    pool = await get_pool()
    if pool:
        try:
            row = await pool.fetchrow(
                """
                INSERT INTO prontuarios
                  (paciente_id, tipo, texto_livre,
                   pa_sistolica, pa_diastolica, fc, peso_kg, spo2, ia_modelo)
                VALUES ($1::uuid, $2::tipo_consulta, $3, $4, $5, $6, $7, $8, 'gemini')
                RETURNING id, created_at
                """,
                dados.paciente_id, tipo_norm, dados.texto_livre,
                dados.pa_sistolica, dados.pa_diastolica, dados.fc,
                dados.peso_kg, dados.spo2,
            )
            return {
                "status": "salvo",
                "id": str(row["id"]),
                "paciente_id": dados.paciente_id,
                "tipo": tipo_norm,
                "timestamp": row["created_at"].isoformat(),
                "proximo_passo": "POST /api/ia/soap para gerar SOAP",
            }
        except Exception as exc:
            logger.error("Erro ao salvar prontuário: %s", exc)

    return {
        "status": "recebido",
        "paciente_id": dados.paciente_id,
        "tipo": dados.tipo,
        "timestamp": datetime.utcnow().isoformat(),
        "proximo_passo": "POST /api/ia/soap para gerar SOAP",
    }


@router.get("/{prontuario_id}")
async def buscar_prontuario(prontuario_id: str):
    pool = await get_pool()
    if pool:
        try:
            row = await pool.fetchrow(
                """
                SELECT id, paciente_id, medico_id, tipo, data_consulta,
                       texto_livre, soap_subjetivo, soap_objetivo,
                       soap_avaliacao, soap_plano,
                       pa_sistolica, pa_diastolica, fc, peso_kg, spo2,
                       cid_sugerido, cid_confirmado, ia_modelo, created_at
                FROM prontuarios
                WHERE id = $1::uuid
                """,
                prontuario_id,
            )
            if row is None:
                raise HTTPException(404, "Prontuário não encontrado.")
            return dict(row)
        except HTTPException:
            raise
        except Exception as exc:
            logger.error("Erro ao buscar prontuário: %s", exc)

    return {"id": prontuario_id, "status": "endpoint ativo — conectar ao banco"}
