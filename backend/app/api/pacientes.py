"""
Cadastro de paciente — cada profissional só vê e altera as próprias pacientes.

GET   /api/pacientes/lista       busca por nome, CPF ou telefone
POST  /api/pacientes/criar       nova ficha
GET   /api/pacientes/{id}        ficha + últimos atendimentos vinculados
PATCH /api/pacientes/{id}        altera a ficha (ativo=false arquiva)
Ficha não é apagada pela interface: é arquivada (guarda do prontuário).
"""
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import require_clinico
from app.services.db import get_pool
from app.services.pacientes import cpf_valido

logger = logging.getLogger(__name__)
router = APIRouter()

FUSO = timezone(timedelta(hours=-3))  # Brasília
CAMPOS = ("id", "nome", "data_nascimento", "cpf", "telefone", "email", "gestacoes", "partos", "abortos",
          "cesareas", "alergias", "comorbidades", "medicamentos", "observacoes", "ativo", "created_at")


class PacienteReq(BaseModel):
    nome: Optional[str] = Field(default=None, max_length=200)
    data_nascimento: Optional[str] = None      # AAAA-MM-DD
    cpf: Optional[str] = Field(default=None, max_length=20)
    telefone: Optional[str] = Field(default=None, max_length=40)
    email: Optional[str] = Field(default=None, max_length=254)
    gestacoes: Optional[int] = Field(default=None, ge=0, le=30)
    partos: Optional[int] = Field(default=None, ge=0, le=30)
    abortos: Optional[int] = Field(default=None, ge=0, le=30)
    cesareas: Optional[int] = Field(default=None, ge=0, le=30)
    alergias: Optional[str] = Field(default=None, max_length=2000)
    comorbidades: Optional[str] = Field(default=None, max_length=2000)
    medicamentos: Optional[str] = Field(default=None, max_length=2000)
    observacoes: Optional[str] = Field(default=None, max_length=5000)


class PacienteAtualizar(PacienteReq):
    ativo: Optional[bool] = None


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


def _idade(nasc: Optional[date]) -> Optional[int]:
    if not nasc:
        return None
    hoje = datetime.now(FUSO).date()
    return hoje.year - nasc.year - ((hoje.month, hoje.day) < (nasc.month, nasc.day))


def _saida(r) -> dict:
    d = {c: r[c] for c in CAMPOS}
    d["id"] = str(d["id"])
    d["idade"] = _idade(d["data_nascimento"])
    d["data_nascimento"] = d["data_nascimento"].isoformat() if d["data_nascimento"] else None
    d["created_at"] = d["created_at"].isoformat()
    return d


def _campos(req: PacienteReq) -> dict:
    """Só os campos enviados, limpos e validados. Texto vazio vira NULL."""
    d = req.model_dump(exclude_unset=True)
    for k, v in d.items():
        if isinstance(v, str):
            d[k] = v.strip() or None
    if "nome" in d:
        d["nome"] = " ".join((d["nome"] or "").split())
        if len(d["nome"]) < 2:
            raise HTTPException(400, "Informe o nome da paciente.")
    if d.get("data_nascimento"):
        try:
            nasc = date.fromisoformat(d["data_nascimento"])
        except ValueError:
            raise HTTPException(400, "Data de nascimento inválida.")
        if not (date(1900, 1, 1) <= nasc <= datetime.now(FUSO).date()):
            raise HTTPException(400, "Data de nascimento fora do intervalo possível.")
        d["data_nascimento"] = nasc
    if d.get("cpf"):
        d["cpf"] = "".join(ch for ch in d["cpf"] if ch.isdigit())
        if not cpf_valido(d["cpf"]):
            raise HTTPException(400, "CPF inválido. Confira os números ou deixe em branco.")
    if d.get("email") and ("@" not in d["email"] or any(ch.isspace() for ch in d["email"])):
        raise HTTPException(400, "E-mail da paciente inválido.")
    return d


CPF_REPETIDO = "Você já tem uma paciente cadastrada com este CPF."


@router.get("/lista")
async def listar(busca: Optional[str] = None, arquivadas: bool = False, limite: int = 50,
                 usuario=Depends(require_clinico)):
    pool = await _pool()
    args: list = [usuario["id"], not arquivadas]
    filtro = ""
    termo = (busca or "").strip()[:100]
    if termo:
        # strpos em vez de ILIKE: % e _ digitados na busca não viram curinga
        args.append(termo)
        filtro = "AND (strpos(lower(nome), lower($3)) > 0"
        numeros = "".join(ch for ch in termo if ch.isdigit())
        if len(numeros) >= 3:
            args.append(numeros)
            filtro += (" OR strpos(COALESCE(cpf, ''), $4) > 0"
                       " OR strpos(regexp_replace(COALESCE(telefone, ''), '[^0-9]', '', 'g'), $4) > 0")
        filtro += ")"
    args.append(max(1, min(200, limite)))
    rows = await pool.fetch(
        f"""SELECT * FROM pacientes_usuario WHERE usuario_id = $1 AND ativo = $2 {filtro}
            ORDER BY lower(nome), created_at LIMIT ${len(args)}""", *args)
    return {"pacientes": [_saida(r) for r in rows]}


@router.post("/criar")
async def criar(req: PacienteReq, usuario=Depends(require_clinico)):
    d = _campos(req)
    if not d.get("nome"):
        raise HTTPException(400, "Informe o nome da paciente.")
    pool = await _pool()
    cols = list(d)          # nomes vêm do modelo, nunca do texto enviado
    try:
        row = await pool.fetchrow(
            f"""INSERT INTO pacientes_usuario (usuario_id, {', '.join(cols)})
                VALUES ($1, {', '.join(f'${i + 2}' for i in range(len(cols)))}) RETURNING *""",
            usuario["id"], *d.values())
    except asyncpg.UniqueViolationError:
        raise HTTPException(409, CPF_REPETIDO)
    return {"paciente": _saida(row)}


@router.get("/{paciente_id}")
async def ficha(paciente_id: UUID, usuario=Depends(require_clinico)):
    pool = await _pool()
    row = await pool.fetchrow(
        "SELECT * FROM pacientes_usuario WHERE id = $1 AND usuario_id = $2", paciente_id, usuario["id"])
    if not row:
        raise HTTPException(404, "Paciente não encontrada.")
    hist = await pool.fetch(
        """SELECT * FROM (
             SELECT 'prontuario' AS origem, id, created_at AS quando, tipo, LEFT(COALESCE(soap, texto_livre), 180) AS resumo
               FROM prontuarios_usuario WHERE usuario_id = $1 AND paciente_id = $2
             UNION ALL
             SELECT 'pre_natal', id, data_consulta, ig_semanas || 's' || ig_dias || 'd', LEFT(texto_livre, 180)
               FROM consultas_prenatal_usuario WHERE usuario_id = $1 AND paciente_id = $2
             UNION ALL
             SELECT 'agenda', id, data_hora, tipo, LEFT(motivo, 180)
               FROM agenda_usuario WHERE usuario_id = $1 AND paciente_id = $2
             UNION ALL
             SELECT 'teleconsulta', id, data_hora, status, LEFT(notas, 180)
               FROM atendimentos_teleconsulta WHERE usuario_id = $1 AND paciente_id = $2
           ) h ORDER BY quando DESC NULLS LAST LIMIT 50""", usuario["id"], paciente_id)
    return {"paciente": _saida(row), "historico": [
        {**dict(h), "id": str(h["id"]), "quando": h["quando"].isoformat() if h["quando"] else None} for h in hist]}


@router.patch("/{paciente_id}")
async def atualizar(paciente_id: UUID, req: PacienteAtualizar, usuario=Depends(require_clinico)):
    d = _campos(req)
    if "ativo" in d and d["ativo"] is None:
        d.pop("ativo")
    if not d:
        raise HTTPException(400, "Nada para alterar.")
    pool = await _pool()
    sets = ", ".join(f"{k} = ${i + 3}" for i, k in enumerate(d))
    try:
        row = await pool.fetchrow(
            f"""UPDATE pacientes_usuario SET {sets}, updated_at = NOW()
                WHERE id = $1 AND usuario_id = $2 RETURNING *""", paciente_id, usuario["id"], *d.values())
    except asyncpg.UniqueViolationError:
        raise HTTPException(409, CPF_REPETIDO)
    if not row:
        raise HTTPException(404, "Paciente não encontrada.")
    return {"paciente": _saida(row)}
