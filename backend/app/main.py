import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import prontuario, ia, prenatal, tego, agenda, teleconsulta, auth, admin, video, mentoria, relato, historico, simulado, cronograma, turmas, pergunte_ia, pacientes, meus_dados
from app.api.auth import require_clinico
from app.migrate import run_migrations

import sys

# Logs no stdout: o Railway marca tudo que sai no stderr como "error", o que escondia os erros reais
logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s", stream=sys.stdout)
for _nome in ("uvicorn", "uvicorn.error", "uvicorn.access"):
    _lg = logging.getLogger(_nome)
    _lg.handlers = []
    _lg.propagate = True
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("google_genai.models").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)


async def _seed_admin():
    """Cria usuário master se ainda não existir. Lê credenciais de env vars."""
    master_email = os.getenv("MASTER_EMAIL", "").strip().lower()
    master_senha = os.getenv("MASTER_SENHA", "").strip()
    if not master_email or not master_senha:
        logger.warning("MASTER_EMAIL / MASTER_SENHA não configurados — seed admin ignorado")
        return

    from app.services.db import get_pool
    from passlib.context import CryptContext

    pool = await get_pool()
    if not pool:
        logger.warning("Banco indisponível — seed admin ignorado")
        return

    exists = await pool.fetchval(
        "SELECT id FROM usuarios WHERE email = $1", master_email
    )
    if exists:
        logger.info("Admin já existe: %s", master_email)
        return

    pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
    h = pwd_ctx.hash(master_senha)
    await pool.execute(
        "INSERT INTO usuarios (nome, email, senha_hash, role) VALUES ($1, $2, $3, 'admin')",
        "Administrador Master", master_email, h,
    )
    logger.info("Usuário admin criado: %s", master_email)


async def _trocar_para_banco_novo():
    """NOVO_DATABASE_URL: copia os dados uma única vez e passa a usar o banco novo (com disco e backup)."""
    novo = os.getenv("NOVO_DATABASE_URL", "").strip()
    antigo = os.getenv("DATABASE_URL", "").strip()
    if not novo or novo == antigo:
        return
    from app.services import migracao_banco
    try:
        if await migracao_banco.ja_migrado(novo):
            logger.info("Banco novo já migrado — usando o banco novo.")
            os.environ["DATABASE_URL"] = novo
            return
        await run_migrations(novo)          # cria as tabelas no banco novo
        if antigo and await migracao_banco.copiar(antigo, novo):
            os.environ["DATABASE_URL"] = novo
            logger.info("Sistema passou a usar o banco novo.")
    except Exception as exc:
        logger.error("Não foi possível usar o banco novo (continua no antigo): %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await _trocar_para_banco_novo()
    await run_migrations()
    await _seed_admin()
    from app.services.backup import rotina_diaria
    from app.services.db import get_pool
    tarefa_backup = asyncio.create_task(rotina_diaria(get_pool))
    yield
    tarefa_backup.cancel()


# Documentação automática da API (/docs, /redoc, /openapi.json) só fica aberta com DOCS_PUBLICAS=1:
# em produção ela mostrava a lista completa de rotas para qualquer pessoa.
_docs = os.getenv("DOCS_PUBLICAS", "") == "1"

app = FastAPI(
    docs_url="/docs" if _docs else None,
    redoc_url="/redoc" if _docs else None,
    openapi_url="/openapi.json" if _docs else None,
    title="TEGO AprovaIA API",
    description="Backend do TEGO AprovaIA",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3003",
        "https://aprovatego.com.br",
        "https://www.aprovatego.com.br",
        "https://pepmh2.vercel.app",
        "https://pepmh2.mhcuidar.com.br",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router,       prefix="/api/auth",        tags=["autenticação"])
app.include_router(meus_dados.router, prefix="/api/meus-dados",  tags=["meus dados"])
app.include_router(admin.router,      prefix="/api/admin",       tags=["admin"])
app.include_router(video.router,      prefix="/api/video",       tags=["mentoria vídeo"])
# Módulos clínicos: a trava fica no router inteiro, então rota nova já nasce protegida.
# Teleconsulta e IA têm rotas abertas a outros (sala da paciente, painel inicial): lá a trava é por rota.
_clinico = [Depends(require_clinico)]
app.include_router(pacientes.router,  prefix="/api/pacientes",   tags=["pacientes"],  dependencies=_clinico)
app.include_router(prontuario.router, prefix="/api/prontuario",  tags=["prontuário"], dependencies=_clinico)
app.include_router(prenatal.router,   prefix="/api/prenatal",    tags=["pré-natal"],  dependencies=_clinico)
app.include_router(tego.router,       prefix="/api/tego",        tags=["TEGO"])
app.include_router(ia.router,         prefix="/api/ia",          tags=["IA clínica"])
app.include_router(agenda.router,     prefix="/api/agenda",      tags=["agenda"],     dependencies=_clinico)
app.include_router(teleconsulta.router, prefix="/api/teleconsulta", tags=["teleconsulta"])
app.include_router(mentoria.router,     prefix="/api/mentoria",     tags=["mentoria"])
app.include_router(relato.router,       prefix="/api/relatos",      tags=["relato clínico"])
app.include_router(historico.router,    prefix="/api/historico",    tags=["histórico"])
app.include_router(simulado.router,     prefix="/api/tego/simulado-completo", tags=["simulado completo"])
app.include_router(cronograma.router,   prefix="/api/cronograma",   tags=["cronograma"])
app.include_router(turmas.router,       prefix="/api/turmas",       tags=["turmas"])
app.include_router(pergunte_ia.router,  prefix="/api/pergunte-ia",  tags=["pergunte à IA"])


@app.get("/health")
async def health():
    return {"status": "ok", "version": "2.0.0", "app": "TEGO AprovaIA"}
