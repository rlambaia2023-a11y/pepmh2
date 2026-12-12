"""
Cópia única do banco antigo para o banco novo (Postgres com disco e backup).

Como funciona (no início do servidor):
  - NOVO_DATABASE_URL definido → cria as tabelas no banco novo, copia todas as linhas
    do banco atual (DATABASE_URL), confere a contagem de cada tabela e, se tudo bater,
    o servidor passa a usar o banco novo.
  - A cópia roda uma vez só: o banco novo guarda a marca na tabela _migracao_banco.
    Nas próximas subidas, ele só usa o banco novo, sem copiar de novo (não sobrescreve nada).
  - Se algo falhar, nada é trocado: o sistema continua no banco antigo e o erro vai para o log.
"""
import io
import json
import logging

import asyncpg

logger = logging.getLogger(__name__)


def _url(u: str) -> str:
    return u.replace("postgres://", "postgresql://", 1)


async def _tabelas(con) -> list[str]:
    rows = await con.fetch(
        """SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_migracao_banco'
           ORDER BY c.relname""")
    return [r["relname"] for r in rows]


async def _colunas(con, tabela: str) -> list[str]:
    rows = await con.fetch(
        """SELECT attname FROM pg_attribute WHERE attrelid = ('public.' || quote_ident($1))::regclass
           AND attnum > 0 AND NOT attisdropped AND attgenerated = '' ORDER BY attnum""", tabela)
    return [r["attname"] for r in rows]


async def ja_migrado(novo_url: str) -> bool:
    con = await asyncpg.connect(_url(novo_url))
    try:
        if not await con.fetchval("SELECT to_regclass('public._migracao_banco') IS NOT NULL"):
            return False
        return bool(await con.fetchval("SELECT 1 FROM _migracao_banco WHERE concluida LIMIT 1"))
    finally:
        await con.close()


async def copiar(antigo_url: str, novo_url: str) -> bool:
    """Copia tudo do antigo para o novo. Devolve True se terminou e conferiu as contagens."""
    antigo = await asyncpg.connect(_url(antigo_url))
    novo = await asyncpg.connect(_url(novo_url))
    resumo: dict[str, int] = {}
    try:
        tabelas_antigo = await _tabelas(antigo)
        tabelas_novo = set(await _tabelas(novo))
        faltando = [t for t in tabelas_antigo if t not in tabelas_novo]
        if faltando:
            raise RuntimeError(f"Tabelas que não existem no banco novo: {faltando}")

        async with novo.transaction():
            # Sem checar chaves estrangeiras durante a cópia (a ordem das tabelas não importa);
            # os dados vêm de um banco que já respeitava essas regras.
            await novo.execute("SET LOCAL session_replication_role = replica")
            for t in tabelas_antigo:
                await novo.execute(f'TRUNCATE TABLE public."{t}" CASCADE')
            for t in tabelas_antigo:
                cols_antigo = await _colunas(antigo, t)
                cols_novo = set(await _colunas(novo, t))
                cols = [c for c in cols_antigo if c in cols_novo]
                buf = io.BytesIO()
                await antigo.copy_from_table(t, columns=cols, output=buf, format="binary")
                buf.seek(0)
                await novo.copy_to_table(t, columns=cols, source=buf, format="binary")
                n_antigo = await antigo.fetchval(f'SELECT COUNT(*) FROM public."{t}"')
                n_novo = await novo.fetchval(f'SELECT COUNT(*) FROM public."{t}"')
                if n_antigo != n_novo:
                    raise RuntimeError(f"Contagem diferente em {t}: antigo {n_antigo}, novo {n_novo}")
                resumo[t] = n_novo

            # Sequências (colunas numéricas automáticas) continuam do ponto certo
            seqs = await novo.fetch(
                """SELECT s.relname AS seq, t.relname AS tabela, a.attname AS coluna
                   FROM pg_class s JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a','i')
                   JOIN pg_class t ON t.oid = d.refobjid
                   JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
                   JOIN pg_namespace n ON n.oid = s.relnamespace
                   WHERE s.relkind = 'S' AND n.nspname = 'public'""")
            for s in seqs:
                await novo.execute(
                    f"""SELECT setval('public."{s['seq']}"',
                          COALESCE((SELECT MAX("{s['coluna']}") FROM public."{s['tabela']}"), 0) + 1, false)""")

            await novo.execute(
                """CREATE TABLE IF NOT EXISTS _migracao_banco (
                     id SERIAL PRIMARY KEY, concluida BOOLEAN NOT NULL, tabelas JSONB NOT NULL,
                     criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW())""")
            await novo.execute("INSERT INTO _migracao_banco (concluida, tabelas) VALUES (true, $1::jsonb)",
                               json.dumps(resumo))
        logger.info("Migração do banco concluída: %d tabelas, %d linhas. Detalhe: %s",
                    len(resumo), sum(resumo.values()), resumo)
        return True
    except Exception as exc:
        logger.error("Migração do banco FALHOU (sistema continua no banco antigo): %s", exc)
        return False
    finally:
        await antigo.close()
        await novo.close()
