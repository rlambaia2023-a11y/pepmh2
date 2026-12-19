"""Pool asyncpg compartilhado para todo o backend."""
import logging
import os

import asyncpg

logger = logging.getLogger(__name__)
_pool: asyncpg.Pool | None = None


async def get_pool() -> asyncpg.Pool | None:
    global _pool
    if _pool is not None:
        return _pool
    db_url = os.getenv("DATABASE_URL", "")
    if not db_url:
        logger.warning("DATABASE_URL não configurado — operações sem banco.")
        return None
    db_url = db_url.replace("postgres://", "postgresql://", 1)
    try:
        _pool = await asyncpg.create_pool(
            db_url, min_size=1, max_size=10,
            server_settings={"timezone": "America/Sao_Paulo"})   # CURRENT_DATE vira o dia de Brasília; TIMESTAMPTZ não muda
        logger.info("Pool DB criado com sucesso.")
    except Exception as exc:
        logger.error("Falha ao criar pool DB: %s", exc)
        _pool = None
    return _pool
