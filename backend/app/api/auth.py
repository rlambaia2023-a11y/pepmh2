import logging
import os
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

from app.services.db import get_pool

router = APIRouter()
logger = logging.getLogger(__name__)

SECRET_KEY = os.getenv("JWT_SECRET", "mentoria-tego-dev-secret-change-in-prod")
ALGORITHM = "HS256"
TOKEN_EXPIRE_HOURS = 24

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)


def criar_token(data: dict) -> str:
    exp = datetime.utcnow() + timedelta(hours=TOKEN_EXPIRE_HOURS)
    return jwt.encode({**data, "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)


async def get_usuario_atual(token: str = Depends(oauth2_scheme)):
    if not token:
        raise HTTPException(status_code=401, detail="Token não fornecido")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Token inválido")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido ou expirado")

    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, ativo, bio, avatar_url FROM usuarios WHERE id = $1 AND ativo = true",
        user_id,
    )
    if not row:
        raise HTTPException(status_code=401, detail="Usuário não encontrado")
    return dict(row)


class LoginReq(BaseModel):
    email: str
    senha: str


def _build_response(row: dict) -> dict:
    token = criar_token({"sub": str(row["id"]), "role": row["role"], "nome": row["nome"]})
    return {
        "access_token": token,
        "token_type": "bearer",
        "id": str(row["id"]),
        "nome": row["nome"],
        "email": row["email"],
        "role": row["role"],
    }


@router.post("/login")
async def login(req: LoginReq):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, senha_hash, ativo FROM usuarios WHERE email = $1",
        req.email.lower().strip(),
    )
    if not row or not row["ativo"]:
        raise HTTPException(status_code=401, detail="Email ou senha incorretos")
    if not pwd_ctx.verify(req.senha, row["senha_hash"]):
        raise HTTPException(status_code=401, detail="Email ou senha incorretos")

    return _build_response(dict(row))


@router.post("/token")
async def login_form(form: OAuth2PasswordRequestForm = Depends()):
    pool = await get_pool()
    if not pool:
        raise HTTPException(status_code=503, detail="Banco indisponível")

    row = await pool.fetchrow(
        "SELECT id, nome, email, role, senha_hash, ativo FROM usuarios WHERE email = $1",
        form.username.lower().strip(),
    )
    if not row or not row["ativo"] or not pwd_ctx.verify(form.password, row["senha_hash"]):
        raise HTTPException(status_code=401, detail="Credenciais incorretas")

    data = _build_response(dict(row))
    return {"access_token": data["access_token"], "token_type": "bearer"}


@router.get("/me")
async def me(usuario=Depends(get_usuario_atual)):
    return usuario
