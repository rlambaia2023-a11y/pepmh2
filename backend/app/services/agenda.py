"""
Lógica da Agenda GO: slots disponíveis, protocolos de retorno,
geração de lembretes e validações de agendamento.
"""
from datetime import date, datetime, time, timedelta
from dataclasses import dataclass
from typing import Optional

from app.services.datas import FUSO, data_br, hora_br


# ─────────────────────────────────────────
# TIPOS DE CONSULTA E DURAÇÕES
# ─────────────────────────────────────────

TIPOS_CONSULTA = {
    "ginecologica":  {"label": "Consulta Ginecológica",        "cor": "#6366f1", "duracao": 30},
    "pre_natal":     {"label": "Pré-natal",                    "cor": "#ec4899", "duracao": 20},
    "pos_parto":     {"label": "Pós-parto",                    "cor": "#f97316", "duracao": 30},
    "urgencia":      {"label": "Urgência GO",                  "cor": "#ef4444", "duracao": 45},
    "retorno":       {"label": "Retorno",                      "cor": "#8b5cf6", "duracao": 20},
    "oncologia":     {"label": "GO Oncológica",                "cor": "#0ea5e9", "duracao": 40},
    "reproducao":    {"label": "Reprodução Humana",            "cor": "#10b981", "duracao": 50},
    "primeira_vez":  {"label": "1ª Consulta",                  "cor": "#f59e0b", "duracao": 60},
}


# ─────────────────────────────────────────
# PROTOCOLO DE RETORNO PRÉ-NATAL (FEBRASGO / MS)
# ─────────────────────────────────────────

PROTOCOLO_RETORNO = [
    # (ig_min, ig_max, intervalo_semanas)
    (6,  27, 4),   # mensal
    (28, 35, 2),   # quinzenal
    (36, 40, 1),   # semanal
    (41, 99, 2),   # pós-termo: em 48h (arredondado para dias)
]

CONSULTAS_MINIMAS_PRENATAL = [
    # (semana ideal, tipo)
    (8,  "pre_natal",  "1ª consulta — anamnese completa, sorologias, tipagem"),
    (12, "pre_natal",  "2ª consulta — resultado exames + morfológica 1T"),
    (20, "pre_natal",  "3ª consulta — morfológica 2T + TTGO"),
    (28, "pre_natal",  "4ª consulta — hemograma, TTGO (se não realizado)"),
    (32, "pre_natal",  "5ª consulta — doppler umbilical, posição fetal"),
    (36, "pre_natal",  "6ª consulta — Strep B, NST, discussão via de parto"),
    (38, "pre_natal",  "7ª consulta — plano de parto"),
    (40, "pre_natal",  "8ª consulta — avaliação do termo"),
    (42, "pos_parto",  "Consulta pós-parto (42 dias)"),
]


def proxima_consulta_prenatal(ig_semanas: int, ig_dias: int = 0) -> dict:
    """Calcula quando deve ser a próxima consulta pré-natal (MS: mensal até 28s, quinzenal 28–36s, semanal 36–41s)."""
    if ig_semanas >= 41:
        # Gestação prolongada: reavaliação em até 48 h (vitalidade fetal e discussão de indução)
        return {
            "intervalo_semanas": 0,
            "dias_ate_proximo": 2,
            "descricao": "em até 48 horas",
            "protocolo": f"IG {ig_semanas}s — gestação ≥41 semanas: reavaliar em até 48 h "
                         "(vitalidade fetal e discutir indução)",
        }
    if ig_semanas < 6:
        return {"intervalo_semanas": 4, "dias_ate_proximo": 28, "descricao": "mensal",
                "protocolo": f"IG {ig_semanas}s — mensal"}
    for ig_min, ig_max, intervalo in PROTOCOLO_RETORNO:
        if ig_min <= ig_semanas <= ig_max:
            dias_proximo = intervalo * 7
            return {
                "intervalo_semanas": intervalo,
                "dias_ate_proximo": dias_proximo,
                "descricao": _descricao_intervalo(intervalo),
                "protocolo": f"IG {ig_semanas}s — {_descricao_intervalo(intervalo)}",
            }
    return {"intervalo_semanas": 2, "dias_ate_proximo": 14, "descricao": "quinzenal"}


def _descricao_intervalo(semanas: int) -> str:
    if semanas == 1:  return "semanal"
    if semanas == 2:  return "quinzenal"
    if semanas == 4:  return "mensal"
    return f"a cada {semanas} semanas"


def gerar_retornos_prenatal(
    data_primeira_consulta: date,
    dum: date,
    ig_atual_semanas: int,
    data_parto_prevista: date,
) -> list[dict]:
    """
    Gera todos os retornos futuros de pré-natal a partir da consulta atual.
    Retorna lista de {data, ig_prevista, tipo, descricao}.
    """
    retornos = []
    data_atual = data_primeira_consulta
    ig_atual = ig_atual_semanas

    while ig_atual < 42:
        protocolo = proxima_consulta_prenatal(ig_atual)
        dias = protocolo["dias_ate_proximo"]

        # Se vai além do parto previsto, usa data do pós-parto
        if ig_atual >= 40:
            data_proxima = data_parto_prevista + timedelta(days=42)
            tipo = "pos_parto"
            descricao = "Consulta pós-parto (42 dias)"
            ig_proxima = None
        else:
            data_proxima = data_atual + timedelta(days=dias)
            ig_proxima_semanas = ig_atual + protocolo["intervalo_semanas"]
            ig_proxima = f"{ig_proxima_semanas}s0d"
            tipo = "pre_natal"
            descricao = protocolo["protocolo"]

        retornos.append({
            "data_sugerida": data_proxima.isoformat(),
            "ig_prevista": ig_proxima,
            "tipo": tipo,
            "descricao": descricao,
            "origem": "retorno_automatico",
        })

        if tipo == "pos_parto":
            break

        data_atual = data_proxima
        ig_atual += max(1, protocolo["intervalo_semanas"])

    return retornos


# ─────────────────────────────────────────
# GERADOR DE SLOTS DISPONÍVEIS
# ─────────────────────────────────────────

@dataclass
class Slot:
    inicio: datetime
    fim: datetime
    disponivel: bool = True


def gerar_slots_dia(
    data: date,
    hora_inicio: time = time(8, 0),
    hora_fim: time = time(18, 0),
    intervalo_min: int = 20,
    almoco_inicio: time = time(12, 0),
    almoco_fim: time = time(13, 0),
    consultas_ocupadas: list[dict] | None = None,
    bloqueios: list[dict] | None = None,
) -> list[Slot]:
    """Gera todos os slots do dia e marca os ocupados."""
    slots: list[Slot] = []
    atual = datetime.combine(data, hora_inicio)
    fim_expediente = datetime.combine(data, hora_fim)
    almoco_dt_ini = datetime.combine(data, almoco_inicio)
    almoco_dt_fim = datetime.combine(data, almoco_fim)

    while atual < fim_expediente:
        fim_slot = atual + timedelta(minutes=intervalo_min)

        # Pula almoço
        if atual >= almoco_dt_ini and atual < almoco_dt_fim:
            atual = almoco_dt_fim
            continue

        disponivel = True

        # Checa consultas ocupadas
        for c in (consultas_ocupadas or []):
            c_ini = datetime.fromisoformat(c["data_hora"])
            c_fim = datetime.fromisoformat(c["data_hora_fim"])
            if atual < c_fim and fim_slot > c_ini:
                disponivel = False
                break

        # Checa bloqueios
        if disponivel:
            for b in (bloqueios or []):
                b_ini = datetime.fromisoformat(b["inicio"])
                b_fim = datetime.fromisoformat(b["fim"])
                if atual < b_fim and fim_slot > b_ini:
                    disponivel = False
                    break

        slots.append(Slot(inicio=atual, fim=fim_slot, disponivel=disponivel))
        atual = fim_slot

    return slots


def contar_disponibilidade(slots: list[Slot]) -> dict:
    total = len(slots)
    ocupados = sum(1 for s in slots if not s.disponivel)
    return {
        "total": total,
        "ocupados": ocupados,
        "livres": total - ocupados,
        "taxa_ocupacao": round((ocupados / total * 100) if total else 0, 1),
    }


# ─────────────────────────────────────────
# GERADOR DE MENSAGEM DE LEMBRETE
# ─────────────────────────────────────────

def gerar_mensagem_lembrete(
    nome_paciente: str,
    nome_medico: str,
    data_hora: datetime,
    tipo: str,
    ig: str | None = None,
    antecedencia: str = "24 horas",
) -> str:
    tipo_label = TIPOS_CONSULTA.get(tipo, {}).get("label", tipo)
    ig_txt = f"\n🤰 IG: {ig}" if ig else ""
    return (
        f"Olá, {nome_paciente}! 👋\n\n"
        f"Lembrete: você tem uma consulta marcada em {antecedencia}.\n\n"
        f"📅 {data_br(data_hora)} às {hora_br(data_hora)}\n"
        f"🩺 {tipo_label}"
        f"{ig_txt}\n"
        f"👨‍⚕️ Dra./Dr. {nome_medico}\n\n"
        f"Para confirmar, responda SIM.\nPara cancelar, responda NÃO.\n\n"
        f"TEGO AprovaIA — Use seu tempo a seu favor\nMHCuidar"
    )


# ─────────────────────────────────────────
# AVISO DE HORÁRIO (passado ou ocupado)
# ─────────────────────────────────────────

async def aviso_horario(pool, usuario_id, inicio: datetime, duracao_min: int,
                        ignorar=None, conferir_passado: bool = True) -> Optional[str]:
    """Texto do aviso, ou None se o horário está livre. Confere agenda e teleconsultas da mesma profissional.

    É aviso, não bloqueio: encaixe e registro retroativo existem, e quem agenda pode confirmar."""
    if conferir_passado and inicio < datetime.now(FUSO):
        return f"Este horário já passou: {data_br(inicio)} às {hora_br(inicio)}."
    ocupado = await pool.fetchrow(
        """SELECT paciente_nome, data_hora, dur FROM (
             SELECT paciente_nome, data_hora, COALESCE(duracao_min, 30) AS dur FROM agenda_usuario
              WHERE usuario_id = $1 AND id IS DISTINCT FROM $4::uuid
                AND COALESCE(status, '') NOT IN ('cancelada_medico', 'cancelada_paciente', 'cancelado', 'falta')
             UNION ALL
             SELECT paciente_nome, data_hora, COALESCE(duracao_min, 30) FROM atendimentos_teleconsulta
              WHERE usuario_id = $1 AND status IN ('agendada', 'sala_aberta', 'paciente_aguarda', 'em_andamento')
           ) o
           WHERE data_hora < $3 AND data_hora + make_interval(mins => dur) > $2
           ORDER BY data_hora LIMIT 1""",
        usuario_id, inicio, inicio + timedelta(minutes=duracao_min), ignorar)
    if not ocupado:
        return None
    fim = ocupado["data_hora"] + timedelta(minutes=ocupado["dur"])
    return (f"Você já tem {ocupado['paciente_nome'] or 'um compromisso'} em {data_br(ocupado['data_hora'])}, "
            f"das {hora_br(ocupado['data_hora'])} às {hora_br(fim)}.")
