"""
Restaura um backup da MENTORIA TEGO (.json.gz, o .zip recebido por e-mail ou o .zip do botão Backup completo).

Uso:
    DATABASE_URL=postgresql://... python tools/restaurar_backup.py backup-mentoria-tego-AAAA-MM-DD-HHMM.json.gz
    (acrescente --sim para pular a confirmação)

O que faz: para cada tabela do arquivo que existe no banco, apaga o conteúdo atual e põe de volta o do backup,
tudo numa transação só (se algo falhar, nada muda). As tabelas precisam existir: suba o backend uma vez
no banco novo antes, para as migrations criarem a estrutura.
"""
import asyncio
import gzip
import json
import os
import sys
import zipfile

import asyncpg


async def main(caminho: str, confirmar: bool) -> None:
    if caminho.endswith(".zip"):                       # cópia recebida por e-mail: o .json.gz vem dentro do zip
        with zipfile.ZipFile(caminho) as z:              # e-mail diário ou backup completo do painel
            banco = next(n for n in z.namelist() if n.endswith(".json.gz"))
            dados = json.loads(gzip.decompress(z.read(banco)))
    else:
        with gzip.open(caminho, "rt", encoding="utf-8") as f:
            dados = json.load(f)
    cab, tabelas = dados["cabecalho"], dados["tabelas"]
    print(f"Backup de {cab['gerado_em']} — {len(tabelas)} tabelas, {sum(cab['linhas'].values())} registros.")
    if confirmar and input("Isto SUBSTITUI os dados atuais do banco. Digite RESTAURAR para seguir: ") != "RESTAURAR":
        print("Cancelado.")
        return
    con = await asyncpg.connect(os.environ["DATABASE_URL"])
    try:
        existentes = {r["tablename"] for r in await con.fetch("SELECT tablename FROM pg_tables WHERE schemaname='public'")}
        alvo = [t for t in tabelas if t in existentes]
        faltando = [t for t in tabelas if t not in existentes]
        async with con.transaction():
            await con.execute("SET LOCAL session_replication_role = replica")   # sem checar chaves durante a carga
            await con.execute("TRUNCATE " + ", ".join(f'public."{t}"' for t in alvo) + " RESTART IDENTITY CASCADE")
            for t in alvo:
                linhas = tabelas[t]
                if linhas:
                    # colunas calculadas pelo banco (GENERATED) não recebem valor: ele recalcula sozinho
                    cols = [r["attname"] for r in await con.fetch(
                        """SELECT a.attname FROM pg_attribute a
                           WHERE a.attrelid = ('public."' || $1 || '"')::regclass AND a.attnum > 0
                             AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum""", t)]
                    lista = ", ".join(f'"{c}"' for c in cols)
                    await con.execute(
                        f'INSERT INTO public."{t}" ({lista}) OVERRIDING SYSTEM VALUE '
                        f'SELECT {lista} FROM json_populate_recordset(NULL::public."{t}", $1::json)',
                        json.dumps(linhas))
                print(f"  {t}: {len(linhas)}")
            # sequências voltam a continuar do maior id
            seqs = await con.fetch(
                """SELECT c.relname AS tabela, a.attname AS coluna, pg_get_serial_sequence('public.'||quote_ident(c.relname), a.attname) AS seq
                   FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
                   JOIN pg_namespace n ON n.oid = c.relnamespace
                   WHERE n.nspname='public' AND c.relkind='r' AND a.attnum > 0
                     AND pg_get_serial_sequence('public.'||quote_ident(c.relname), a.attname) IS NOT NULL""")
            for s in seqs:
                await con.execute(
                    f"SELECT setval('{s['seq']}', coalesce((SELECT max(\"{s['coluna']}\") FROM public.\"{s['tabela']}\"), 0) + 1, false)")
        if faltando:
            print("Tabelas do backup que não existem neste banco (ignoradas):", ", ".join(faltando))
        print("Restauração concluída.")
    finally:
        await con.close()


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    asyncio.run(main(sys.argv[1], "--sim" not in sys.argv))
