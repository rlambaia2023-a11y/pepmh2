import asyncio
import html
from uuid import UUID
import logging
import os
from typing import Optional

import asyncpg
from fastapi import APIRouter, Depends, HTTPException
from passlib.context import CryptContext
from pydantic import BaseModel

from app.api.auth import get_usuario_atual, token_de
from app.services.db import get_pool

router = APIRouter()
logger = logging.getLogger(__name__)
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")

ROLES_VALIDOS = ("admin", "professor", "mentor", "aluno")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://pepmh2.vercel.app")
# Conta dona do sistema: não pode ser excluída, desativada, rebaixada nem trocar de e-mail pelo painel
MASTER_EMAIL = (os.getenv("MASTER_EMAIL") or "mh.cuidarsaude@gmail.com").strip().lower()


def _eh_master(email: Optional[str]) -> bool:
    return (email or "").strip().lower() == MASTER_EMAIL


def _avisar_usuario(email: str, assunto: str, corpo: str) -> None:
    """Envia em segundo plano, sem travar a resposta do painel."""
    import threading
    from app.services.email import enviar_email, moldura
    threading.Thread(target=enviar_email, args=(email, assunto, moldura(assunto, corpo)), daemon=True).start()


def require_admin(usuario=Depends(get_usuario_atual)):
    if usuario["role"] != "admin":
        raise HTTPException(status_code=403, detail="Acesso restrito a administradores")
    return usuario


def require_professor_ou_admin(usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ("admin", "professor", "mentor"):
        raise HTTPException(status_code=403, detail="Acesso restrito")
    return usuario


class CriarUsuarioReq(BaseModel):
    nome: str
    email: str
    senha: str
    role: str = "aluno"
    bio: Optional[str] = None


class AtualizarSenhaReq(BaseModel):
    nova_senha: str


class AtualizarEmailReq(BaseModel):
    email: str


class AtualizarUsuarioReq(BaseModel):
    nome: Optional[str] = None
    role: Optional[str] = None
    bio: Optional[str] = None
    ativo: Optional[bool] = None


# ── Admin: listar todos ──────────────────────────────────────────────────────

@router.get("/usuarios")
async def listar_usuarios(filtro: Optional[str] = None, admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    if filtro == "pendente":
        rows = await pool.fetch(
            "SELECT id, nome, email, role, ativo, cadastro_status, email_confirmado, bio, created_at FROM usuarios WHERE cadastro_status='pendente' ORDER BY created_at DESC"
        )
    else:
        rows = await pool.fetch(
            "SELECT id, nome, email, role, ativo, cadastro_status, email_confirmado, bio, created_at FROM usuarios ORDER BY role, nome"
        )
    return [{**dict(r), "master": _eh_master(r["email"])} for r in rows]


@router.post("/usuarios/{user_id}/aprovar")
async def aprovar_usuario(user_id: UUID, admin=Depends(require_admin)):
    """Aprova um cadastro pendente — ativa o usuário."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    row = await pool.fetchrow("SELECT id, nome, email FROM usuarios WHERE id=$1", user_id)
    if not row:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    await pool.execute(
        "UPDATE usuarios SET ativo=true, cadastro_status='aprovado', email_confirmado=true, updated_at=NOW() WHERE id=$1",
        user_id,
    )
    _avisar_usuario(row["email"], "Seu cadastro foi aprovado 🎉",
                    f"""<p>Olá, {row['nome'].split(' ')[0]}! Seu acesso ao TEGO AprovaIA foi liberado.</p>
                    <p><a href="{FRONTEND_URL}/login" style="background:#c73b82;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">Entrar agora</a></p>""")
    return {"ok": True, "message": f"Usuário {row['nome']} aprovado."}


@router.post("/usuarios/{user_id}/rejeitar")
async def rejeitar_usuario(user_id: UUID, admin=Depends(require_admin)):
    """Rejeita (e desativa) um cadastro pendente."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    row = await _usuario_ou_404(pool, user_id)
    async with pool.acquire() as con:
        async with con.transaction():
            await _proteger_admin(con, admin, user_id, True)
            await con.execute(
                "UPDATE usuarios SET ativo=false, cadastro_status='rejeitado', updated_at=NOW() WHERE id=$1",
                user_id,
            )
    _avisar_usuario(row["email"], "Sobre o seu cadastro no TEGO AprovaIA",
                    f"""<p>Olá, {row['nome'].split(' ')[0]}. Seu cadastro não foi aprovado.
                    Se achar que houve engano, responda para mh.cuidarsaude@gmail.com.</p>""")
    return {"ok": True, "message": f"Cadastro de {row['nome']} rejeitado."}


@router.get("/usuarios/{user_id}")
async def obter_usuario(user_id: UUID, admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    row = await pool.fetchrow(
        "SELECT id, nome, email, role, ativo, bio, created_at FROM usuarios WHERE id = $1", user_id
    )
    if not row:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    return dict(row)


# ── Admin: testar envio de e-mail (Brevo) ────────────────────────────────────

@router.post("/teste-email")
async def teste_email(admin=Depends(require_admin)):
    from app.services.email import enviar_email, moldura
    ok, detalhe = await asyncio.to_thread(
        enviar_email, admin["email"], "Teste de e-mail do TEGO AprovaIA",
        moldura("Teste de e-mail", "<p>Se você recebeu esta mensagem, o envio pela Brevo está funcionando.</p>"))
    return {"ok": ok, "detalhe": detalhe, "para": admin["email"]}


# ── Admin: criar usuário ─────────────────────────────────────────────────────

@router.post("/usuarios")
async def criar_usuario(req: CriarUsuarioReq, admin=Depends(require_admin)):
    if len(req.senha or "") < 6:
        raise HTTPException(status_code=400, detail="A senha deve ter pelo menos 6 caracteres.")
    if not req.nome.strip() or "@" not in req.email:
        raise HTTPException(status_code=400, detail="Informe nome e e-mail válidos.")
    if req.role not in ROLES_VALIDOS:
        raise HTTPException(status_code=400, detail=f"Role inválido. Use: {ROLES_VALIDOS}")

    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    h = pwd_ctx.hash(req.senha)
    try:
        row = await pool.fetchrow(
            """INSERT INTO usuarios (nome, email, senha_hash, role, bio)
               VALUES ($1, $2, $3, $4, $5) RETURNING id""",
            req.nome, req.email.lower().strip(), h, req.role, req.bio,
        )
        uid = str(row["id"])

        # Cria banco correspondente
        if req.role == "aluno":
            await pool.execute(
                "INSERT INTO banco_aluno (usuario_id) VALUES ($1) ON CONFLICT DO NOTHING", uid
            )
        elif req.role in ("professor", "mentor"):
            await pool.execute(
                "INSERT INTO banco_professor (usuario_id) VALUES ($1) ON CONFLICT DO NOTHING", uid
            )

        return {"id": uid, "mensagem": "Usuário criado com sucesso"}
    except Exception as exc:
        if "unique" in str(exc).lower():
            raise HTTPException(status_code=409, detail="Email já cadastrado")
        logger.error("Erro ao criar usuário: %s", exc)
        raise HTTPException(status_code=400, detail="Não foi possível criar o usuário.")


# ── Admin: atualizar usuário ─────────────────────────────────────────────────

async def _proteger_admin(con, admin, user_id, perde_admin: bool) -> None:
    """Impede o admin de se trancar fora e o sistema de ficar sem nenhum admin ativo.

    Chamar dentro da mesma transação da alteração: a trava nas linhas dos admins faz dois
    administradores que tentem desativar um ao outro ao mesmo tempo passarem um de cada vez."""
    if not perde_admin:
        return
    if str(admin["id"]) == str(user_id):
        raise HTTPException(status_code=400, detail="Você não pode desativar nem tirar o perfil de admin da sua própria conta.")
    alvo = await con.fetchrow("SELECT email FROM usuarios WHERE id = $1", user_id)
    if alvo and _eh_master(alvo["email"]):
        raise HTTPException(status_code=403, detail="A conta Master não pode ser excluída, desativada nem perder o perfil de admin.")
    ativos = {str(r["id"]) for r in await con.fetch(
        "SELECT id FROM usuarios WHERE role = 'admin' AND ativo = true ORDER BY id FOR UPDATE")}
    if ativos == {str(user_id)}:
        raise HTTPException(status_code=400, detail="Este é o único administrador ativo.")
    if str(admin["id"]) not in ativos:      # perdeu o acesso entre o login conferido e a trava
        raise HTTPException(status_code=403, detail="Acesso restrito a administradores")


@router.patch("/usuarios/{user_id}")
async def atualizar_usuario(user_id: UUID, req: AtualizarUsuarioReq, admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    sets, vals = [], []
    if req.nome is not None:
        sets.append(f"nome = ${len(vals)+1}"); vals.append(req.nome)
    if req.role is not None:
        if req.role not in ROLES_VALIDOS:
            raise HTTPException(status_code=400, detail="Role inválido")
        sets.append(f"role = ${len(vals)+1}"); vals.append(req.role)
    if req.bio is not None:
        sets.append(f"bio = ${len(vals)+1}"); vals.append(req.bio)
    if req.ativo is not None:
        sets.append(f"ativo = ${len(vals)+1}"); vals.append(req.ativo)
        if req.ativo:
            # reativar pelo painel libera o acesso de fato (antes ficava "pendente" e sem conseguir entrar)
            sets.append("cadastro_status = 'aprovado'"); sets.append("email_confirmado = true")

    if not sets:
        raise HTTPException(status_code=400, detail="Nenhum campo para atualizar")

    sets.append("updated_at = NOW()")
    vals.append(user_id)
    q = f"UPDATE usuarios SET {', '.join(sets)} WHERE id = ${len(vals)}"
    async with pool.acquire() as con:
        async with con.transaction():
            await _proteger_admin(con, admin, user_id,
                                  (req.ativo is False) or (req.role is not None and req.role != "admin"))
            r = await con.execute(q, *vals)
    if r.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    return {"mensagem": "Usuário atualizado"}


@router.patch("/usuarios/{user_id}/senha")
async def alterar_senha(user_id: UUID, req: AtualizarSenhaReq, admin=Depends(require_admin)):
    if len(req.nova_senha or "") < 6:
        raise HTTPException(status_code=400, detail="A senha deve ter pelo menos 6 caracteres.")
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    email = await pool.fetchval("SELECT email FROM usuarios WHERE id = $1", user_id)
    if _eh_master(email) and str(admin["id"]) != str(user_id):
        raise HTTPException(status_code=403, detail="Só o próprio Master pode trocar a senha da conta Master.")
    h = pwd_ctx.hash(req.nova_senha)
    r = await pool.execute(
        "UPDATE usuarios SET senha_hash = $1, updated_at = NOW() WHERE id = $2", h, user_id
    )
    if r.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    resp = {"mensagem": "Senha atualizada"}
    if str(admin["id"]) == str(user_id):      # a própria sessão também caiu: segue com um token novo
        resp["access_token"] = token_de({**admin, "senha_hash": h})
    return resp


@router.patch("/usuarios/{user_id}/email")
async def alterar_email(user_id: UUID, req: AtualizarEmailReq, admin=Depends(require_admin)):
    """Corrige o e-mail de login. Se o cadastro ainda não foi confirmado, manda um código novo ao endereço certo."""
    novo = (req.email or "").strip().lower()
    local, _, dominio = novo.partition("@")
    if (not local or "@" in dominio or "." not in dominio.strip(".") or len(novo) > 254
            or any(ch.isspace() for ch in novo)):
        raise HTTPException(status_code=400, detail="E-mail inválido.")
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    u = await pool.fetchrow("SELECT id, nome, email, email_confirmado FROM usuarios WHERE id = $1", user_id)
    if not u:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    if _eh_master(u["email"]):
        raise HTTPException(status_code=403, detail="O e-mail da conta Master não pode ser trocado pelo painel.")
    if _eh_master(novo):
        raise HTTPException(status_code=409, detail="Este e-mail é reservado à conta Master.")
    if novo == u["email"]:
        raise HTTPException(status_code=400, detail="Este já é o e-mail do usuário.")
    try:
        await pool.execute("UPDATE usuarios SET email = $1, updated_at = NOW() WHERE id = $2", novo, user_id)
    except asyncpg.UniqueViolationError:
        raise HTTPException(status_code=409, detail="Já existe outro usuário com este e-mail.")
    logger.info("E-mail do usuário %s alterado pelo admin %s", user_id, admin["id"])

    if not u["email_confirmado"]:
        from app.api.auth import _enviar_codigo
        enviado, _ = await _enviar_codigo(pool, u["id"], u["nome"], novo)
        return {"ok": True, "email": novo,
                "mensagem": "E-mail corrigido. " + ("Enviamos um código de confirmação para o novo endereço."
                            if enviado else "Não conseguimos enviar o código agora; o usuário pode pedir o reenvio.")}
    _avisar_usuario(novo, "Seu e-mail de acesso foi atualizado",
                    f"""<p>Olá, {html.escape(u['nome'].split(' ')[0])}! A partir de agora, entre no TEGO AprovaIA com este e-mail.
                    Sua senha continua a mesma.</p>
                    <p><a href="{FRONTEND_URL}/login" style="background:#c73b82;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">Entrar</a></p>""")
    return {"ok": True, "email": novo, "mensagem": "E-mail alterado. Avisamos o usuário no novo endereço."}


@router.delete("/usuarios/{user_id}")
async def excluir_usuario(user_id: UUID, admin=Depends(require_admin)):
    """Exclui a conta de vez. Os dados do usuário saem junto (ON DELETE CASCADE); turmas e salas que ele criou ficam.
    Para só bloquear o acesso, use PATCH com ativo=false."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    u = await _usuario_ou_404(pool, user_id)
    from app.services.simulado import cancelar_preparo
    async with pool.acquire() as con:
        async with con.transaction():
            await _proteger_admin(con, admin, user_id, True)
            for r in await con.fetch("SELECT id FROM tego_simulados_v2 WHERE usuario_id = $1 AND status = 'preparando'", user_id):
                cancelar_preparo(str(r["id"]))
            # única referência a usuarios sem ON DELETE: o assunto fica, só perde o autor
            await con.execute("UPDATE mentoria_assuntos SET criado_por = NULL WHERE criado_por = $1", user_id)
            await con.execute("DELETE FROM usuarios WHERE id = $1", user_id)
    logger.info("Usuário %s excluído pelo admin %s", user_id, admin["id"])
    return {"ok": True, "mensagem": f"Usuário {u['nome']} excluído."}


# ── Histórico e simulados de qualquer usuário (só master) ────────────────────

async def _usuario_ou_404(pool, user_id: UUID):
    row = await pool.fetchrow("SELECT id, nome, email, role FROM usuarios WHERE id = $1", user_id)
    if not row:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    return row


@router.get("/usuarios/{user_id}/historico")
async def historico_do_usuario(user_id: UUID, admin=Depends(require_admin)):
    """Resumo do histórico de estudo e todos os simulados (qualquer status) do usuário."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    u = await _usuario_ou_404(pool, user_id)
    tot = await pool.fetchrow(
        """SELECT (SELECT COUNT(*) FROM tego_respostas_v2 WHERE usuario_id = $1) AS questoes,
                  (SELECT COUNT(*) FROM tego_respostas_v2 WHERE usuario_id = $1 AND correta) AS acertos,
                  (SELECT COUNT(*) FROM tego_simulados_v2 WHERE usuario_id = $1) AS simulados,
                  (SELECT COUNT(*) FROM atividades_usuario WHERE usuario_id = $1 AND tipo <> 'sala_entrada') AS atividades""",
        user_id)
    sims = await pool.fetch(
        """SELECT id, modo, status, total_questoes, total_acertos, nota_percentual, nota_ginecologia,
                  nota_obstetricia, aprovado, created_at, concluido_em
           FROM tego_simulados_v2 WHERE usuario_id = $1 ORDER BY created_at DESC LIMIT 200""", user_id)
    return {
        "usuario": {"id": str(u["id"]), "nome": u["nome"], "email": u["email"], "role": u["role"]},
        "totais": dict(tot),
        "simulados": [{
            "id": str(r["id"]), "modo": r["modo"], "status": r["status"], "total_questoes": r["total_questoes"],
            "total_acertos": r["total_acertos"],
            "nota": float(r["nota_percentual"]) if r["nota_percentual"] is not None else None,
            "ginecologia": float(r["nota_ginecologia"]) if r["nota_ginecologia"] is not None else None,
            "obstetricia": float(r["nota_obstetricia"]) if r["nota_obstetricia"] is not None else None,
            "aprovado": r["aprovado"],
            "data": (r["concluido_em"] or r["created_at"]).isoformat(),
        } for r in sims],
    }


@router.delete("/usuarios/{user_id}/historico")
async def apagar_historico(user_id: UUID, admin=Depends(require_admin)):
    """Zera o histórico de estudo: questões respondidas, simulados e linha do tempo.
    Mantém a conta, turmas, flashcards, cronograma, aulas, anotações de mentoria e presenças em sala."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    await _usuario_ou_404(pool, user_id)
    from app.services.simulado import cancelar_preparo
    for r in await pool.fetch("SELECT id FROM tego_simulados_v2 WHERE usuario_id = $1 AND status = 'preparando'", user_id):
        cancelar_preparo(str(r["id"]))
    async with pool.acquire() as con:
        async with con.transaction():
            resp = await con.execute("DELETE FROM tego_respostas_v2 WHERE usuario_id = $1", user_id)
            sims = await con.execute("DELETE FROM tego_simulados_v2 WHERE usuario_id = $1", user_id)
            ativ = await con.execute(
                "DELETE FROM atividades_usuario WHERE usuario_id = $1 AND tipo <> 'sala_entrada'", user_id)
            await con.execute(
                """UPDATE banco_aluno SET tego_sessoes = 0, tego_acertos = 0, tego_total = 0, updated_at = NOW()
                   WHERE usuario_id = $1""", user_id)
    n = lambda tag: int(tag.split()[-1])
    logger.info("Histórico do usuário %s apagado pelo admin %s", user_id, admin["id"])
    return {"ok": True, "questoes": n(resp), "simulados": n(sims), "atividades": n(ativ)}


# ── Banco do aluno (auto) ────────────────────────────────────────────────────

@router.get("/meu-banco")
async def meu_banco(usuario=Depends(get_usuario_atual)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    uid = str(usuario["id"])
    if usuario["role"] == "aluno":
        row = await pool.fetchrow("SELECT * FROM banco_aluno WHERE usuario_id = $1", uid)
        if not row:
            await pool.execute("INSERT INTO banco_aluno (usuario_id) VALUES ($1)", uid)
            row = await pool.fetchrow("SELECT * FROM banco_aluno WHERE usuario_id = $1", uid)
    else:
        row = await pool.fetchrow("SELECT * FROM banco_professor WHERE usuario_id = $1", uid)
        if not row:
            await pool.execute("INSERT INTO banco_professor (usuario_id) VALUES ($1)", uid)
            row = await pool.fetchrow("SELECT * FROM banco_professor WHERE usuario_id = $1", uid)
    return dict(row) if row else {}


# ── Backup do banco (só master) ───────────────────────────────────────────────
from fastapi.responses import Response  # noqa: E402

from app.services import backup as bkp  # noqa: E402


@router.get("/backup/status")
async def backup_status(admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    rows = await pool.fetch(
        "SELECT origem, tamanho_bytes, total_linhas, ok, detalhe, criado_em FROM backup_log ORDER BY criado_em DESC LIMIT 10")
    return {"automatico": os.getenv("BACKUP_AUTOMATICO", "1") != "0", "hora": bkp.HORA_AUTOMATICA,
            "email_destino": bkp.destino_email(),
            "ultimos": [{**dict(r), "criado_em": r["criado_em"].isoformat()} for r in rows]}


@router.get("/backup/baixar")
async def backup_baixar(admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    arquivo, cab = await bkp.gerar_backup(pool)
    await bkp.registrar(pool, "download", len(arquivo), sum(cab["linhas"].values()), True, admin["email"])
    nome = bkp.nome_arquivo()
    return Response(arquivo, media_type="application/gzip",
                    headers={"Content-Disposition": f'attachment; filename="{nome}"', "Cache-Control": "no-store",
                             "X-Backup-Nome": nome})


@router.post("/backup/enviar-email")
async def backup_enviar_email(admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    r = await bkp.backup_por_email(pool, "email_manual")
    if not r["ok"]:
        raise HTTPException(502, f"O backup foi gerado, mas o e-mail não saiu: {r['detalhe']}")
    return r


# ── Google Drive dos backups (só master) ─────────────────────────────────────
from fastapi.responses import RedirectResponse  # noqa: E402

from app.services import google_drive as gdrive  # noqa: E402


@router.get("/backup/google/status")
async def gdrive_status(admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    return await gdrive.status(pool)


@router.post("/backup/google/conectar")
async def gdrive_conectar(admin=Depends(require_admin)):
    if not gdrive.configurado():
        raise HTTPException(400, "Falta configurar GOOGLE_DRIVE_CLIENT_ID e GOOGLE_DRIVE_CLIENT_SECRET no servidor.")
    return {"url": gdrive.url_autorizacao(admin["id"])}


@router.get("/backup/google/callback", include_in_schema=False)
async def gdrive_callback(code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None):
    """O Google volta para cá depois que o master autoriza; daqui volta para o painel."""
    volta = f"{FRONTEND_URL.rstrip('/')}/admin"
    admin_id = gdrive.validar_state(state or "")
    if error or not code or not admin_id:
        return RedirectResponse(f"{volta}?drive=cancelado" if error else f"{volta}?drive=erro")
    pool = await get_pool()
    dono = await pool.fetchval("SELECT role FROM usuarios WHERE id = $1::uuid", admin_id) if pool else None
    if dono != "admin":
        return RedirectResponse(f"{volta}?drive=erro")
    try:
        await gdrive.concluir_autorizacao(pool, code)
    except Exception as exc:
        logger.error("Conexão com o Google Drive falhou: %s", exc)
        return RedirectResponse(f"{volta}?drive=erro")
    return RedirectResponse(f"{volta}?drive=ok")


@router.post("/backup/google/desconectar")
async def gdrive_desconectar(admin=Depends(require_admin)):
    pool = await get_pool()
    await gdrive.desconectar(pool)
    return {"ok": True}


@router.post("/backup/google/enviar")
async def gdrive_enviar(admin=Depends(require_admin)):
    pool = await get_pool()
    if not (await gdrive.status(pool))["conectado"]:
        raise HTTPException(400, "Conecte o Google Drive primeiro.")
    r = await bkp.backup_no_drive(pool, "drive_manual")
    if not r["ok"]:
        raise HTTPException(502, f"O backup foi gerado, mas o Drive não aceitou: {r['detalhe']}")
    return r


@router.get("/backup/completo")
async def backup_completo(admin=Depends(require_admin)):
    """Tudo do sistema num .zip para guardar no computador do administrador."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    arquivo, nome, info = await bkp.gerar_backup_completo(pool)
    await bkp.registrar(pool, "completo_computador", len(arquivo), info["total_registros"], True, admin["email"])
    return Response(arquivo, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{nome}"', "Cache-Control": "no-store",
                             "X-Backup-Nome": nome, "Access-Control-Expose-Headers": "X-Backup-Nome"})



@router.get("/backup/email-diagnostico")
async def backup_email_diagnostico(admin=Depends(require_admin)):
    """Mostra, direto da Brevo, o que aconteceu com os e-mails mandados para o endereço dos backups."""
    import asyncio as _aio
    return await _aio.to_thread(bkp.eventos_email, 3)
