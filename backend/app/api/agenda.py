import logging

import asyncpg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime, time, timedelta

from app.api.auth import get_usuario_atual
from app.services.datas import ler_instante
from app.services.db import get_pool
from app.services.pacientes import resolver_paciente
from app.services.agenda import (
    TIPOS_CONSULTA,
    gerar_slots_dia,
    proxima_consulta_prenatal,
    gerar_retornos_prenatal,
    gerar_mensagem_lembrete,
    contar_disponibilidade,
    aviso_horario,
)

router = APIRouter()
logger = logging.getLogger(__name__)


# ── TIPOS DE CONSULTA ─────────────────────────────────────────────────────────

@router.get("/tipos")
async def listar_tipos():
    return [{"id": k, **v} for k, v in TIPOS_CONSULTA.items()]


# ── SLOTS DISPONÍVEIS ─────────────────────────────────────────────────────────

class SlotsReq(BaseModel):
    data: str                           # YYYY-MM-DD
    hora_inicio: str = "08:00"
    hora_fim:    str = "18:00"
    intervalo_min: int = 20
    consultas_ocupadas: list[dict] = []
    bloqueios: list[dict] = []


@router.post("/slots")
async def slots_disponiveis(req: SlotsReq):
    try:
        data = date.fromisoformat(req.data)
        hi = time.fromisoformat(req.hora_inicio)
        hf = time.fromisoformat(req.hora_fim)
    except ValueError:
        raise HTTPException(400, "Data ou horário inválido.")
    if hf <= hi or not (5 <= req.intervalo_min <= 240):
        raise HTTPException(400, "Horário final deve ser depois do inicial e o intervalo entre 5 e 240 min.")

    slots = gerar_slots_dia(
        data=data,
        hora_inicio=hi,
        hora_fim=hf,
        intervalo_min=req.intervalo_min,
        consultas_ocupadas=req.consultas_ocupadas,
        bloqueios=req.bloqueios,
    )

    return {
        "data": req.data,
        "slots": [
            {
                "inicio": s.inicio.strftime("%H:%M"),
                "fim":    s.fim.strftime("%H:%M"),
                "disponivel": s.disponivel,
            }
            for s in slots
        ],
        "resumo": contar_disponibilidade(slots),
    }


# ── PRÓXIMO RETORNO PRÉ-NATAL ─────────────────────────────────────────────────

class RetornoPreNatalReq(BaseModel):
    ig_semanas: int
    ig_dias: int = 0


@router.post("/retorno-prenatal")
async def calcular_retorno_prenatal(req: RetornoPreNatalReq):
    if not (0 <= req.ig_semanas <= 45):
        raise HTTPException(400, "IG inválida.")
    return proxima_consulta_prenatal(req.ig_semanas, req.ig_dias)


# ── GERAR TODOS OS RETORNOS DA GESTAÇÃO ───────────────────────────────────────

class RetornosGestacaoReq(BaseModel):
    data_consulta_atual: str    # YYYY-MM-DD
    dum: str                    # YYYY-MM-DD
    ig_atual_semanas: int
    data_parto_prevista: str    # YYYY-MM-DD


@router.post("/retornos-gestacao")
async def gerar_todos_retornos(req: RetornosGestacaoReq):
    try:
        d_atual, d_dum = date.fromisoformat(req.data_consulta_atual), date.fromisoformat(req.dum)
        date.fromisoformat(req.data_parto_prevista)
    except ValueError:
        raise HTTPException(400, "Datas inválidas. Use AAAA-MM-DD.")
    retornos = gerar_retornos_prenatal(
        data_primeira_consulta=d_atual,
        dum=d_dum,
        ig_atual_semanas=req.ig_atual_semanas,
        data_parto_prevista=date.fromisoformat(req.data_parto_prevista),
    )
    return {"retornos": retornos, "total": len(retornos)}


# ── CONSULTAS DO USUÁRIO (gravadas por médico) ───────────────────────────────

STATUS_CONSULTA = {"agendada", "confirmada", "em_atendimento", "realizada",
                   "cancelada_medico", "cancelada_paciente", "falta"}
STATUS_LIVRES = {"cancelada_medico", "cancelada_paciente", "falta"}   # não ocupam o horário


class CriarConsultaReq(BaseModel):
    paciente_nome: Optional[str] = None
    paciente: Optional[str] = None             # nome usado pela tela
    paciente_id: Optional[str] = None          # ficha em pacientes_usuario (opcional)
    tipo: str
    data_hora: str                             # ISO datetime
    duracao_min: Optional[int] = None
    motivo: Optional[str] = None
    ig_prevista: Optional[str] = None
    status: str = "agendada"
    gestacao_id: Optional[str] = None
    origem: str = "medico"
    confirmar: bool = False                    # agenda mesmo no passado ou em horário ocupado


def _dt(valor: str) -> datetime:
    try:
        return ler_instante(valor)
    except ValueError:
        raise HTTPException(400, "Data e hora inválidas.")


def _consulta(r) -> dict:
    status = r["status"] or "agendada"
    if status == "agendado":
        status = "agendada"
    return {
        "id": str(r["id"]), "paciente": r["paciente_nome"] or "",
        "paciente_id": str(r["paciente_id"]) if r["paciente_id"] else None, "tipo": r["tipo"],
        "data_hora": r["data_hora"].isoformat(), "duracao_min": r["duracao_min"], "status": status,
        "motivo": r["motivo"] or "", "ig_prevista": r["ig_prevista"] or None,
        "cor": TIPOS_CONSULTA.get(r["tipo"], {}).get("cor"),
    }


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


@router.post("/consulta")
async def criar_consulta(req: CriarConsultaReq, usuario=Depends(get_usuario_atual)):
    if req.tipo not in TIPOS_CONSULTA:
        raise HTTPException(400, f"Tipo inválido. Válidos: {list(TIPOS_CONSULTA)}")
    pool = await _pool()
    pac_id, nome = await resolver_paciente(pool, usuario["id"], req.paciente_id, req.paciente_nome or req.paciente)
    if not nome:
        raise HTTPException(400, "Informe o nome da paciente.")
    status = req.status if req.status in STATUS_CONSULTA else "agendada"
    duracao = max(5, min(480, req.duracao_min or TIPOS_CONSULTA[req.tipo]["duracao"]))
    inicio = _dt(req.data_hora)
    if not req.confirmar and status not in STATUS_LIVRES:
        if aviso := await aviso_horario(pool, usuario["id"], inicio, duracao):
            raise HTTPException(409, aviso)
    row = await pool.fetchrow(
        """INSERT INTO agenda_usuario
             (usuario_id, titulo, tipo, data_hora, duracao_min, status, paciente_nome, motivo, ig_prevista, paciente_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING *""",
        usuario["id"], (req.motivo or TIPOS_CONSULTA[req.tipo]["label"])[:200], req.tipo, inicio,
        duracao, status, nome, (req.motivo or "").strip() or None, (req.ig_prevista or "").strip() or None,
        pac_id,
    )
    return {"status": "agendado", **_consulta(row), "consulta": _consulta(row)}


@router.get("/minha-agenda")
async def minha_agenda(inicio: Optional[str] = None, fim: Optional[str] = None,
                       usuario=Depends(get_usuario_atual)):
    """Consultas e compromissos do usuário (opcionalmente num intervalo de datas)."""
    pool = await _pool()
    args, filtro = [usuario["id"]], ""
    if inicio:
        args.append(_dt(inicio)); filtro += f" AND data_hora >= ${len(args)}"
    if fim:
        args.append(_dt(fim)); filtro += f" AND data_hora < ${len(args)}"
    rows = await pool.fetch(
        f"""SELECT * FROM agenda_usuario WHERE usuario_id = $1 {filtro} ORDER BY data_hora ASC LIMIT 2000""", *args)
    consultas = [_consulta(r) for r in rows]
    return {"consultas": consultas, "eventos": [
        {"id": str(r["id"]), "titulo": r["titulo"], "tipo": r["tipo"], "data_hora": r["data_hora"].isoformat(),
         "duracao_min": r["duracao_min"], "status": r["status"], "paciente_nome": r["paciente_nome"],
         "observacoes": r["observacoes"], "link_sala": r["link_sala"]} for r in rows]}


class AtualizarConsultaReq(BaseModel):
    confirmar: bool = False
    paciente: Optional[str] = None
    paciente_id: Optional[str] = None
    tipo: Optional[str] = None
    data_hora: Optional[str] = None
    duracao_min: Optional[int] = None
    motivo: Optional[str] = None
    ig_prevista: Optional[str] = None
    status: Optional[str] = None


async def _conferir_mudanca(pool, usuario_id, consulta_id: str, campos: dict):
    """Só avisa quando a mudança mexe no horário: anotar ou trocar o status de consulta antiga não gera aviso."""
    try:
        atual = await pool.fetchrow(
            "SELECT id, data_hora, duracao_min, status FROM agenda_usuario WHERE id = $1::uuid AND usuario_id = $2",
            consulta_id, usuario_id)
    except asyncpg.DataError:
        atual = None
    if not atual:
        raise HTTPException(404, "Consulta não encontrada.")
    novo = {**dict(atual), **campos}
    if novo["status"] in STATUS_LIVRES:
        return
    mudou_hora = novo["data_hora"] != atual["data_hora"]
    if not (mudou_hora or novo["duracao_min"] != atual["duracao_min"] or atual["status"] in STATUS_LIVRES):
        return
    aviso = await aviso_horario(pool, usuario_id, novo["data_hora"], novo["duracao_min"] or 30,
                                ignorar=atual["id"], conferir_passado=mudou_hora)
    if aviso:
        raise HTTPException(409, aviso)


@router.patch("/consulta/{consulta_id}")
async def atualizar_consulta(consulta_id: str, req: AtualizarConsultaReq, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    campos: dict = {}
    if req.paciente_id or req.paciente is not None:
        # nome novo sem ficha desfaz o vínculo: o registro nunca aponta para outra pessoa
        pac_id, nome = await resolver_paciente(pool, usuario["id"], req.paciente_id, req.paciente)
        if not nome:
            raise HTTPException(400, "Informe o nome da paciente.")
        campos["paciente_id"], campos["paciente_nome"] = pac_id, nome
    if req.tipo is not None:
        if req.tipo not in TIPOS_CONSULTA:
            raise HTTPException(400, "Tipo inválido.")
        campos["tipo"] = req.tipo
    if req.data_hora is not None:
        campos["data_hora"] = _dt(req.data_hora)
    if req.duracao_min is not None:
        campos["duracao_min"] = max(5, min(480, req.duracao_min))
    if req.motivo is not None:
        campos["motivo"] = req.motivo.strip() or None
    if req.ig_prevista is not None:
        campos["ig_prevista"] = req.ig_prevista.strip() or None
    if req.status is not None:
        if req.status not in STATUS_CONSULTA:
            raise HTTPException(400, "Status inválido.")
        campos["status"] = req.status
    if not campos:
        raise HTTPException(400, "Nada para alterar.")
    if not req.confirmar:
        await _conferir_mudanca(pool, usuario["id"], consulta_id, campos)
    sets = ", ".join(f"{k} = ${i + 3}" for i, k in enumerate(campos))
    try:
        row = await pool.fetchrow(
            f"UPDATE agenda_usuario SET {sets}, updated_at = NOW() WHERE id = $1::uuid AND usuario_id = $2 RETURNING *",
            consulta_id, usuario["id"], *campos.values())
    except HTTPException:
        raise
    except Exception:
        row = None
    if not row:
        raise HTTPException(404, "Consulta não encontrada.")
    return {"consulta": _consulta(row)}


@router.delete("/consulta/{consulta_id}")
async def excluir_consulta(consulta_id: str, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    try:
        r = await pool.execute("DELETE FROM agenda_usuario WHERE id = $1::uuid AND usuario_id = $2",
                               consulta_id, usuario["id"])
    except Exception:
        r = "DELETE 0"
    if r == "DELETE 0":
        raise HTTPException(404, "Consulta não encontrada.")
    return {"ok": True}


# ── LEMBRETE ──────────────────────────────────────────────────────────────────

class LembreteReq(BaseModel):
    nome_paciente: str
    nome_medico: str
    data_hora: str
    tipo: str
    ig: Optional[str] = None
    antecedencia: str = "24 horas"


@router.post("/lembrete/mensagem")
async def gerar_lembrete(req: LembreteReq):
    dt = _dt(req.data_hora)
    msg = gerar_mensagem_lembrete(
        req.nome_paciente, req.nome_medico, dt, req.tipo, req.ig, req.antecedencia
    )
    return {"mensagem": msg, "caracteres": len(msg)}


# ── SEMANA (visão calendário) ─────────────────────────────────────────────────

class SemanaReq(BaseModel):
    data_inicio: str    # YYYY-MM-DD (segunda-feira da semana)
    consultas: list[dict] = []


@router.post("/semana")
async def visao_semana(req: SemanaReq):
    try:
        inicio = date.fromisoformat(req.data_inicio)
    except ValueError:
        raise HTTPException(400, "Data inválida. Use AAAA-MM-DD.")
    dias = []
    for i in range(7):
        d = inicio + timedelta(days=i)
        consultas_do_dia = [
            c for c in req.consultas
            if c.get("data_hora", "").startswith(d.isoformat())
        ]
        dias.append({
            "data": d.isoformat(),
            "dia_semana": ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][i],
            "total_consultas": len(consultas_do_dia),
            "consultas": consultas_do_dia,
        })
    return {"semana": dias}
