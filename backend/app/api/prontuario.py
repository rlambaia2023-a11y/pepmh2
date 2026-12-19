"""
Prontuário — cada médico grava e consulta apenas os próprios registros.

POST /api/prontuario/criar        salva um atendimento (texto livre + SOAP gerado)
GET  /api/prontuario/lista        últimos prontuários do usuário (busca por paciente)
GET  /api/prontuario/{id}         um prontuário do usuário
Registros clínicos não são apagados pela interface (guarda do prontuário).
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.pacientes import resolver_paciente

logger = logging.getLogger(__name__)
router = APIRouter()

TIPOS_VALIDOS = {
    "ginecologica", "pre_natal", "pos_parto",
    "urgencia", "retorno", "oncologia", "reproducao_humana",
}


class ProntuarioCreate(BaseModel):
    paciente_nome: Optional[str] = Field(default=None, max_length=200)
    paciente_id: Optional[str] = None          # ficha em pacientes_usuario (opcional)
    tipo: str = "ginecologica"
    texto_livre: str = Field(min_length=1, max_length=20000)
    historico: Optional[dict] = None
    soap: Optional[str] = None
    fonte: Optional[str] = None
    pa_sistolica: Optional[int] = None
    pa_diastolica: Optional[int] = None
    fc: Optional[int] = None
    peso_kg: Optional[float] = None
    spo2: Optional[int] = None
    dum: Optional[str] = None
    ig_semanas: Optional[int] = None
    ig_dias: Optional[int] = None


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


@router.post("/criar")
async def criar_prontuario(dados: ProntuarioCreate, usuario=Depends(get_usuario_atual)):
    if not dados.texto_livre.strip():
        raise HTTPException(400, "Escreva o relato da consulta.")
    tipo = dados.tipo if dados.tipo in TIPOS_VALIDOS else "ginecologica"
    pool = await _pool()
    pac_id, pac_nome = await resolver_paciente(pool, usuario["id"], dados.paciente_id, dados.paciente_nome)
    row = await pool.fetchrow(
        """INSERT INTO prontuarios_usuario
             (usuario_id, paciente_nome, tipo, texto_livre, historico, soap, ia_fonte,
              pa_sistolica, pa_diastolica, fc, peso_kg, spo2, paciente_id)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING id, created_at""",
        usuario["id"], pac_nome, tipo, dados.texto_livre.strip(),
        json.dumps(dados.historico or {}, ensure_ascii=False), dados.soap, dados.fonte,
        dados.pa_sistolica, dados.pa_diastolica, dados.fc, dados.peso_kg, dados.spo2, pac_id,
    )
    return {"status": "salvo", "id": str(row["id"]), "tipo": tipo, "timestamp": row["created_at"].isoformat()}


@router.get("/lista")
async def listar_prontuarios(busca: Optional[str] = None, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    args = [usuario["id"]]
    filtro = ""
    if busca and busca.strip():
        args.append(f"%{busca.strip()}%")
        filtro = "AND (paciente_nome ILIKE $2 OR texto_livre ILIKE $2)"
    rows = await pool.fetch(
        f"""SELECT id, paciente_nome, tipo, LEFT(COALESCE(soap, texto_livre), 180) AS resumo, created_at
            FROM prontuarios_usuario WHERE usuario_id = $1 {filtro}
            ORDER BY created_at DESC LIMIT 50""", *args)
    return {"prontuarios": [{**dict(r), "id": str(r["id"]), "created_at": r["created_at"].isoformat()} for r in rows]}


@router.get("/{prontuario_id}")
async def buscar_prontuario(prontuario_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    try:
        row = await pool.fetchrow(
            "SELECT * FROM prontuarios_usuario WHERE id = $1::uuid AND usuario_id = $2", prontuario_id, usuario["id"])
    except Exception:
        row = None
    if row is None:
        raise HTTPException(404, "Prontuário não encontrado.")
    d = dict(row)
    d["id"] = str(d["id"])
    d["usuario_id"] = str(d["usuario_id"])
    d["paciente_id"] = str(d["paciente_id"]) if d["paciente_id"] else None
    if isinstance(d.get("historico"), str):
        d["historico"] = json.loads(d["historico"])
    return d
