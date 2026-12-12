import asyncio
import logging
import os
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from passlib.context import CryptContext
from pydantic import BaseModel

from app.api.auth import get_usuario_atual
from app.services.db import get_pool

router = APIRouter()
logger = logging.getLogger(__name__)
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")

ROLES_VALIDOS = ("admin", "professor", "mentor", "aluno")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://pepmh2.vercel.app")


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
    return [dict(r) for r in rows]


@router.post("/usuarios/{user_id}/aprovar")
async def aprovar_usuario(user_id: str, admin=Depends(require_admin)):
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
                    f"""<p>Olá, {row['nome'].split(' ')[0]}! Seu acesso ao MENTORIA_TEGO foi liberado.</p>
                    <p><a href="{FRONTEND_URL}/login" style="background:#c73b82;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">Entrar agora</a></p>""")
    return {"ok": True, "message": f"Usuário {row['nome']} aprovado."}


@router.post("/usuarios/{user_id}/rejeitar")
async def rejeitar_usuario(user_id: str, admin=Depends(require_admin)):
    """Rejeita (e desativa) um cadastro pendente."""
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    row = await pool.fetchrow("SELECT id, nome, email FROM usuarios WHERE id=$1", user_id)
    if not row:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    await pool.execute(
        "UPDATE usuarios SET ativo=false, cadastro_status='rejeitado', updated_at=NOW() WHERE id=$1",
        user_id,
    )
    _avisar_usuario(row["email"], "Sobre o seu cadastro no MENTORIA_TEGO",
                    f"""<p>Olá, {row['nome'].split(' ')[0]}. Seu cadastro não foi aprovado.
                    Se achar que houve engano, responda para mh.cuidarsaude@gmail.com.</p>""")
    return {"ok": True, "message": f"Cadastro de {row['nome']} rejeitado."}


@router.get("/usuarios/{user_id}")
async def obter_usuario(user_id: str, admin=Depends(require_admin)):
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
        enviar_email, admin["email"], "Teste de e-mail do MENTORIA_TEGO",
        moldura("Teste de e-mail", "<p>Se você recebeu esta mensagem, o envio pela Brevo está funcionando.</p>"))
    return {"ok": ok, "detalhe": detalhe, "para": admin["email"]}


# ── Admin: criar usuário ─────────────────────────────────────────────────────

@router.post("/usuarios")
async def criar_usuario(req: CriarUsuarioReq, admin=Depends(require_admin)):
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
        raise HTTPException(status_code=400, detail=str(exc))


# ── Admin: atualizar usuário ─────────────────────────────────────────────────

@router.patch("/usuarios/{user_id}")
async def atualizar_usuario(user_id: str, req: AtualizarUsuarioReq, admin=Depends(require_admin)):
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

    if not sets:
        raise HTTPException(status_code=400, detail="Nenhum campo para atualizar")

    sets.append(f"updated_at = NOW()")
    vals.append(user_id)
    q = f"UPDATE usuarios SET {', '.join(sets)} WHERE id = ${len(vals)}"
    await pool.execute(q, *vals)
    return {"mensagem": "Usuário atualizado"}


@router.patch("/usuarios/{user_id}/senha")
async def alterar_senha(user_id: str, req: AtualizarSenhaReq, admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    h = pwd_ctx.hash(req.nova_senha)
    await pool.execute(
        "UPDATE usuarios SET senha_hash = $1, updated_at = NOW() WHERE id = $2", h, user_id
    )
    return {"mensagem": "Senha atualizada"}


@router.delete("/usuarios/{user_id}")
async def desativar_usuario(user_id: str, admin=Depends(require_admin)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")
    await pool.execute(
        "UPDATE usuarios SET ativo = false, updated_at = NOW() WHERE id = $1", user_id
    )
    return {"mensagem": "Usuário desativado"}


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
