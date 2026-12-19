"""Runs SQL migrations on startup — idempotent, safe to repeat."""
import logging
import os
from pathlib import Path

import asyncpg

logger = logging.getLogger(__name__)

MODELS_DIR = Path(__file__).parent / "models"
SQL_FILES = [
    "00_auth_stub.sql",
    "schema_auth.sql",
    "schema.sql",
    "schema_prenatal.sql",           # antes de agenda: agenda referencia gestacoes
    "schema_agenda.sql",
    "schema_tego.sql",
    "schema_teleconsulta.sql",
    "migration_v2_por_usuario.sql",  # tabelas por usuario_id + mentoria + relato
    "migration_v3_historico.sql",    # histórico unificado aluno/professor/mentor
    "migration_v4_simulado_cronograma_turmas.sql",  # simulado 120q, cronograma, turmas
    "migration_v5_confirmacao_email.sql",            # código de confirmação no cadastro
    "migration_v6_modulos_clinicos.sql",
    "migration_v7_link_meet.sql",                     # link do Google Meet em salas e teleconsultas
    "migration_v8_config.sql",                        # configurações do sistema
    "migration_v9_pergunte_ia.sql",                   # página Pergunte à IA (professores)
    "migration_v10_backup.sql",                       # registro dos backups
    "migration_v11_pacientes.sql",                    # cadastro de paciente e vínculo com os módulos clínicos
    "migration_v12_exames_prenatal.sql",              # exames do pré-natal ligados à paciente
]

# Schemas iniciais escritos sem IF NOT EXISTS: só rodam em banco novo (tabela-sentinela ausente)
BASE_SCHEMAS = {
    "schema.sql": "public.medicos",
    "schema_prenatal.sql": "public.gestacoes",
    "schema_agenda.sql": "public.agenda_config",
    "schema_tego.sql": "public.tego_areas",
    "schema_teleconsulta.sql": "public.teleconsultas",
}


async def run_migrations(db_url: str | None = None):
    db_url = db_url or os.getenv("DATABASE_URL")
    if not db_url:
        logger.warning("DATABASE_URL not set — skipping migrations")
        return

    # asyncpg expects postgresql:// not postgres://
    db_url = db_url.replace("postgres://", "postgresql://", 1)

    try:
        conn = await asyncpg.connect(db_url)
    except Exception as exc:
        logger.error("Could not connect to database for migrations: %s", exc)
        return

    try:
        for fname in SQL_FILES:
            sql_path = MODELS_DIR / fname
            if not sql_path.exists():
                logger.warning("Migration file not found: %s", sql_path)
                continue
            sentinela = BASE_SCHEMAS.get(fname)
            if sentinela and await conn.fetchval("SELECT to_regclass($1) IS NOT NULL", sentinela):
                logger.info("Skipped %s (já aplicado)", fname)
                continue
            sql = sql_path.read_text(encoding="utf-8")
            try:
                await conn.execute(sql)
                logger.info("Applied %s", fname)
            except Exception as exc:
                # Many statements use IF NOT EXISTS; log but don't abort
                logger.warning("Error in %s (may be safe to ignore): %s", fname, exc)
    finally:
        await conn.close()
