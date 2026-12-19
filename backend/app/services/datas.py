"""Data e hora de Brasília. O servidor roda em UTC: date.today() vira o dia seguinte às 21h."""
from datetime import date, datetime, timedelta, timezone

FUSO = timezone(timedelta(hours=-3))  # Brasília, sem horário de verão desde 2019


def hoje_br() -> date:
    return datetime.now(FUSO).date()


def ler_instante(valor: str) -> datetime:
    """ISO → datetime com fuso. Sem fuso no texto, vale o horário de Brasília. ValueError se inválido."""
    try:
        dt = datetime.fromisoformat(valor.replace("Z", "+00:00"))
    except AttributeError:
        raise ValueError("data ausente")
    return dt if dt.tzinfo else dt.replace(tzinfo=FUSO)


def data_br(d: date | datetime) -> str:
    return (d.astimezone(FUSO) if isinstance(d, datetime) else d).strftime("%d/%m/%Y")


def hora_br(dt: datetime) -> str:
    return dt.astimezone(FUSO).strftime("%H:%M")
