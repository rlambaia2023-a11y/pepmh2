"""Regras do cadastro de paciente usadas por mais de um módulo clínico."""
from typing import Optional
from uuid import UUID

from fastapi import HTTPException


def cpf_valido(cpf: str) -> bool:
    """Confere os dois dígitos verificadores. Espera só números."""
    if len(cpf) != 11 or not cpf.isdigit() or cpf == cpf[0] * 11:
        return False
    for n in (9, 10):
        soma = sum(int(cpf[i]) * (n + 1 - i) for i in range(n))
        if (soma * 10) % 11 % 10 != int(cpf[n]):
            return False
    return True


async def resolver_paciente(pool, usuario_id, paciente_id: Optional[str],
                            nome: Optional[str]) -> tuple[Optional[UUID], Optional[str]]:
    """(paciente_id, nome) para gravar num registro clínico.

    Com paciente_id, a ficha tem que ser do próprio profissional e o nome vem do cadastro.
    Sem paciente_id, vale o nome digitado (atendimento sem cadastro)."""
    if not paciente_id:
        return None, (nome or "").strip() or None
    try:
        pid = UUID(str(paciente_id))
    except ValueError:
        raise HTTPException(400, "Paciente inválida.")
    cadastro = await pool.fetchval(
        "SELECT nome FROM pacientes_usuario WHERE id = $1 AND usuario_id = $2", pid, usuario_id)
    if cadastro is None:
        raise HTTPException(404, "Paciente não encontrada no seu cadastro.")
    return pid, cadastro
