"""
Meus dados: cada pessoa cuida da própria conta — /api/meus-dados (qualquer perfil logado)

GET    /perfil               nome, e-mail, perfil e aparelhos com Face ID/biometria
PATCH  /perfil               troca o nome
POST   /senha                troca a senha (pede a atual), encerra as outras sessões e devolve um token novo
POST   /email/codigo         pede a troca de e-mail (pede a senha) e manda um código ao endereço novo
POST   /email/confirmar      confere o código e só então troca o e-mail
DELETE /biometrias/{id}      desativa o Face ID/biometria de um aparelho

Nenhuma rota recebe o id da conta: vale sempre a de quem está logado.
"""
import hmac
import logging
from html import escape
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.admin import _avisar_usuario, _eh_master
from app.api.auth import (CODIGO_ESPERA_REENVIO_S, CODIGO_MAX_TENTATIVAS, _FALHAS, _chave_troca, _enviar_codigo,
                          _falhas_recentes, _hash_codigo, _registrar_falha, get_usuario_atual, pwd_ctx, token_de)
from app.services.db import get_pool

router = APIRouter()
logger = logging.getLogger(__name__)


async def _pool():
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return pool


async def _conferir_senha(pool, usuario, senha: str) -> None:
    """Mesmo limite do login: 8 erros em 15 minutos bloqueiam novas tentativas."""
    chave = f"s:{usuario['id']}"
    if _falhas_recentes(chave) >= 8:
        raise HTTPException(429, "Muitas tentativas com a senha errada. Aguarde 15 minutos e tente de novo.")
    atual = await pool.fetchval("SELECT senha_hash FROM usuarios WHERE id = $1", usuario["id"])
    if not senha or len(senha) > 200 or not atual or not pwd_ctx.verify(senha, atual):
        _registrar_falha(chave)
        raise HTTPException(400, "A senha atual está incorreta.")
    _FALHAS.pop(chave, None)


class NomeReq(BaseModel):
    nome: str


class SenhaReq(BaseModel):
    senha_atual: str
    nova_senha: str


class EmailReq(BaseModel):
    email: str
    senha_atual: str


class EmailConfirmarReq(BaseModel):
    email: str
    codigo: str


@router.get("/perfil")
async def perfil(usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    bios = await pool.fetch(
        """SELECT id, credential_id, device_name, created_at FROM webauthn_credentials
           WHERE usuario_id = $1 ORDER BY created_at DESC""", usuario["id"])
    return {
        "id": str(usuario["id"]), "nome": usuario["nome"], "email": usuario["email"], "role": usuario["role"],
        "email_fixo": _eh_master(usuario["email"]),
        "biometrias": [{"id": str(b["id"]), "credential_id": b["credential_id"],
                        "aparelho": b["device_name"] or "Aparelho", "criada_em": b["created_at"].isoformat()} for b in bios],
    }


@router.patch("/perfil")
async def trocar_nome(req: NomeReq, usuario=Depends(get_usuario_atual)):
    nome = " ".join((req.nome or "").split())
    if not 2 <= len(nome) <= 200:
        raise HTTPException(400, "Informe o seu nome completo.")
    pool = await _pool()
    await pool.execute("UPDATE usuarios SET nome = $1, updated_at = NOW() WHERE id = $2", nome, usuario["id"])
    return {"ok": True, "nome": nome, "mensagem": "Nome atualizado."}


@router.post("/senha")
async def trocar_senha(req: SenhaReq, usuario=Depends(get_usuario_atual)):
    if len(req.nova_senha or "") < 6:
        raise HTTPException(400, "A nova senha deve ter pelo menos 6 caracteres.")
    if len(req.nova_senha) > 200:
        raise HTTPException(400, "Senha longa demais.")
    pool = await _pool()
    await _conferir_senha(pool, usuario, req.senha_atual)
    if req.nova_senha == req.senha_atual:
        raise HTTPException(400, "A nova senha precisa ser diferente da atual.")
    h = pwd_ctx.hash(req.nova_senha)
    await pool.execute("UPDATE usuarios SET senha_hash = $1, updated_at = NOW() WHERE id = $2", h, usuario["id"])
    logger.info("Usuário %s trocou a própria senha", usuario["id"])
    return {"ok": True, "access_token": token_de({**usuario, "senha_hash": h}),
            "mensagem": "Senha alterada. Os outros aparelhos conectados precisarão entrar de novo."}


def _email_novo(usuario, email: str) -> str:
    novo = (email or "").strip().lower()
    local, _, dominio = novo.partition("@")
    if (not local or "@" in dominio or "." not in dominio.strip(".") or len(novo) > 254
            or any(ch.isspace() for ch in novo)):
        raise HTTPException(400, "E-mail inválido.")
    if _eh_master(usuario["email"]):
        raise HTTPException(403, "O e-mail da conta Master não pode ser trocado.")
    if _eh_master(novo):
        raise HTTPException(409, "Já existe outra conta com este e-mail.")
    if novo == usuario["email"]:
        raise HTTPException(400, "Este já é o seu e-mail.")
    return novo


@router.post("/email/codigo")
async def pedir_troca_email(req: EmailReq, usuario=Depends(get_usuario_atual)):
    novo = _email_novo(usuario, req.email)
    pool = await _pool()
    await _conferir_senha(pool, usuario, req.senha_atual)
    if await pool.fetchval("SELECT 1 FROM usuarios WHERE email = $1", novo):
        raise HTTPException(409, "Já existe outra conta com este e-mail.")
    espera = await pool.fetchval(
        "SELECT CEIL(EXTRACT(EPOCH FROM (enviado_em + make_interval(secs => $2) - NOW())))::int FROM email_codigos WHERE usuario_id = $1",
        usuario["id"], CODIGO_ESPERA_REENVIO_S)
    if espera and espera > 0:
        raise HTTPException(429, f"Aguarde {espera} segundos para pedir outro código.")
    enviado, _ = await _enviar_codigo(pool, usuario["id"], usuario["nome"], novo, troca=True)
    if not enviado:
        await pool.execute("DELETE FROM email_codigos WHERE usuario_id = $1", usuario["id"])
        raise HTTPException(502, "Não conseguimos enviar o código agora. Seu e-mail continua o mesmo.")
    return {"ok": True, "email": novo, "mensagem": f"Enviamos um código de 6 números para {novo}."}


@router.post("/email/confirmar")
async def confirmar_troca_email(req: EmailConfirmarReq, usuario=Depends(get_usuario_atual)):
    novo = _email_novo(usuario, req.email)
    codigo = "".join(ch for ch in (req.codigo or "") if ch.isdigit())
    pool = await _pool()
    # Conta a tentativa antes de conferir, numa só instrução: pedidos simultâneos não furam o limite
    guardado = await pool.fetchval(
        """UPDATE email_codigos SET tentativas = tentativas + 1
           WHERE usuario_id = $1 AND tentativas < $2 AND expira_em > NOW() RETURNING codigo_hash""",
        usuario["id"], CODIGO_MAX_TENTATIVAS)
    if not guardado:
        raise HTTPException(400, "Este código expirou ou teve tentativas demais. Peça um novo.")
    if len(codigo) != 6 or not hmac.compare_digest(guardado, _hash_codigo(_chave_troca(usuario["id"], novo), codigo)):
        raise HTTPException(400, "Código incorreto.")
    try:
        await pool.execute("UPDATE usuarios SET email = $1, updated_at = NOW() WHERE id = $2", novo, usuario["id"])
    except asyncpg.UniqueViolationError:
        raise HTTPException(409, "Já existe outra conta com este e-mail.")
    await pool.execute("DELETE FROM email_codigos WHERE usuario_id = $1", usuario["id"])
    logger.info("Usuário %s trocou o próprio e-mail", usuario["id"])
    _avisar_usuario(usuario["email"], "O e-mail da sua conta foi trocado",
                    f"""<p>Olá, {escape(usuario['nome'].split(' ')[0])}! Sua conta no TEGO AprovaIA agora usa outro e-mail para entrar.</p>
                    <p>Se não foi você, responda para mh.cuidarsaude@gmail.com o quanto antes.</p>""")
    return {"ok": True, "email": novo, "mensagem": "E-mail trocado. Use o novo no próximo acesso."}


@router.delete("/biometrias/{biometria_id}")
async def remover_biometria(biometria_id: UUID, usuario=Depends(get_usuario_atual)):
    pool = await _pool()
    r = await pool.execute("DELETE FROM webauthn_credentials WHERE id = $1 AND usuario_id = $2",
                           biometria_id, usuario["id"])
    if r.endswith(" 0"):
        raise HTTPException(404, "Aparelho não encontrado.")
    return {"ok": True, "mensagem": "Face ID/biometria desativado neste aparelho."}
