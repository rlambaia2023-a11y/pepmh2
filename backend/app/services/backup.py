"""
Backup do banco da MENTORIA TEGO, sem depender do plano pago do Railway.

- gerar_backup(): copia todas as tabelas do schema public para um arquivo .json.gz
  (o próprio Postgres gera o JSON de cada tabela, e a restauração usa json_populate_recordset,
  então os tipos voltam iguais).
- Cópia automática diária: às 03:00 (horário de Brasília) o servidor gera o backup e manda
  por e-mail, anexado, para BACKUP_EMAIL (padrão: o e-mail master).
- Se o Google Drive estiver conectado no painel, a cópia diária também vai para a pasta "Backups MENTORIA TEGO".
- O master também baixa o arquivo pelo painel e salva onde quiser (Google Drive, computador).
- Restauração: backend/tools/restaurar_backup.py
"""
import asyncio
import base64
import gzip
import io
import json
import logging
import os
import zipfile
from datetime import datetime, timedelta, timezone

import httpx

logger = logging.getLogger(__name__)

FUSO = timezone(timedelta(hours=-3))           # Brasília (sem horário de verão)
HORA_AUTOMATICA = int(os.getenv("BACKUP_HORA", "3") or 3)
LIMITE_ANEXO = 9 * 1024 * 1024                  # acima disso o e-mail vai sem anexo, só com o aviso


def nome_arquivo(quando: datetime | None = None) -> str:
    q = (quando or datetime.now(FUSO)).astimezone(FUSO)
    return f"backup-mentoria-tego-{q:%Y-%m-%d-%H%M}.json.gz"


async def _tabelas(con) -> list[str]:
    rows = await con.fetch(
        """SELECT tablename FROM pg_tables WHERE schemaname = 'public'
           AND tablename NOT IN ('backup_log') ORDER BY tablename""")
    return [r["tablename"] for r in rows]


async def gerar_backup(pool) -> tuple[bytes, dict]:
    """Devolve (arquivo .json.gz, resumo com linhas por tabela)."""
    resumo: dict[str, int] = {}
    partes = []
    async with pool.acquire() as con:
        async with con.transaction(isolation="repeatable_read", readonly=True):   # foto consistente
            for t in await _tabelas(con):
                dados = await con.fetchval(
                    f'SELECT coalesce(json_agg(x), \'[]\'::json)::text FROM public."{t}" x')
                n = await con.fetchval(f'SELECT count(*) FROM public."{t}"')
                resumo[t] = n
                partes.append(f'{json.dumps(t)}:{dados}')
    cab = {"sistema": "MENTORIA_TEGO", "versao": 1,
           "gerado_em": datetime.now(FUSO).isoformat(), "linhas": resumo}
    corpo = '{"cabecalho":' + json.dumps(cab, ensure_ascii=False) + ',"tabelas":{' + ",".join(partes) + "}}"
    return gzip.compress(corpo.encode("utf-8"), compresslevel=9), cab


async def registrar(pool, origem: str, tamanho: int, total_linhas: int, ok: bool, detalhe: str = "") -> None:
    try:
        await pool.execute(
            """INSERT INTO backup_log (origem, tamanho_bytes, total_linhas, ok, detalhe)
               VALUES ($1, $2, $3, $4, $5)""", origem, tamanho, total_linhas, ok, detalhe[:500])
    except Exception as exc:
        logger.warning("backup_log não gravado: %s", exc)


def _enviar_com_anexo(para: str, arquivo: bytes, nome: str, cab: dict) -> tuple[bool, str]:
    chave = os.getenv("BREVO_API_KEY", os.getenv("SMTP_PASS", ""))
    remetente = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", "mh.cuidarsaude@gmail.com"))
    if not chave:
        return False, "BREVO_API_KEY não configurado"
    total = sum(cab["linhas"].values())
    mb = len(arquivo) / 1024 / 1024
    if len(arquivo) <= LIMITE_ANEXO:
        texto = (f"<p>Segue o backup automático da MENTORIA TEGO de {cab['gerado_em'][:16].replace('T', ' ')}.</p>"
                 f"<p>{len(cab['linhas'])} tabelas, {total} registros, {mb:.1f} MB.</p>"
                 "<p>Guarde este arquivo no Google Drive (abra o anexo e escolha <b>Salvar no Drive</b>). "
                 "Ele contém dados pessoais dos usuários: não encaminhe para outras pessoas.</p>")
        # a Brevo não aceita .gz como anexo: vai dentro de um .zip (o restaurar_backup.py aceita os dois)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
            z.writestr(nome, arquivo)
        anexos = [{"name": nome.replace(".json.gz", ".zip"), "content": base64.b64encode(buf.getvalue()).decode()}]
    else:
        texto = (f"<p>O backup de hoje ficou com {mb:.1f} MB, grande demais para ir anexado.</p>"
                 "<p>Baixe pelo painel do administrador, botão <b>Baixar backup</b>.</p>")
        anexos = []
    try:
        r = httpx.post("https://api.brevo.com/v3/smtp/email",
                       headers={"api-key": chave, "Content-Type": "application/json", "accept": "application/json"},
                       json={"sender": {"name": "MENTORIA_TEGO", "email": remetente}, "to": [{"email": para}],
                             "subject": f"Backup MENTORIA TEGO {cab['gerado_em'][:10]}", "htmlContent": texto,
                             **({"attachment": anexos} if anexos else {})},
                       timeout=httpx.Timeout(60.0, connect=10.0))
        if r.status_code in (200, 201, 202):
            mid = (r.json() or {}).get("messageId", "") if r.text else ""
            return True, ("enviado com anexo" if anexos else "enviado sem anexo (arquivo grande)") + (f" · id {mid}" if mid else "")
        return False, f"Brevo {r.status_code}: {r.text[:200]}"
    except Exception as exc:
        return False, f"falha no envio: {exc}"


def destino_email() -> str:
    return (os.getenv("BACKUP_EMAIL") or os.getenv("MASTER_EMAIL") or "mh.cuidarsaude@gmail.com").strip().lower()


async def backup_por_email(pool, origem: str) -> dict:
    arquivo, cab = await gerar_backup(pool)
    total = sum(cab["linhas"].values())
    ok, det = await asyncio.to_thread(_enviar_com_anexo, destino_email(), arquivo, nome_arquivo(), cab)
    await registrar(pool, origem, len(arquivo), total, ok, det)
    (logger.info if ok else logger.error)("Backup %s: %s (%d bytes)", origem, det, len(arquivo))
    return {"ok": ok, "detalhe": det, "tamanho_bytes": len(arquivo), "registros": total, "para": destino_email()}


async def backup_no_drive(pool, origem: str) -> dict:
    from app.services import google_drive as gd
    arquivo, cab = await gerar_backup(pool)
    total = sum(cab["linhas"].values())
    try:
        f = await gd.enviar(pool, arquivo, nome_arquivo())
        await registrar(pool, origem, len(arquivo), total, True, f.get("name", ""))
        logger.info("Backup %s enviado ao Google Drive (%d bytes)", origem, len(arquivo))
        return {"ok": True, "arquivo": f.get("name"), "link": f.get("webViewLink"), "tamanho_bytes": len(arquivo)}
    except Exception as exc:
        await registrar(pool, origem, len(arquivo), total, False, str(exc))
        logger.error("Backup %s no Drive falhou: %s", origem, exc)
        return {"ok": False, "detalhe": str(exc)}


async def _ja_fez_hoje(pool, origem: str = "automatico") -> bool:
    hoje = datetime.now(FUSO).date()
    try:
        # pronto se já saiu um ok hoje, ou se já tentou 3 vezes (não fica insistindo o dia todo)
        r = await pool.fetchrow(
            """SELECT bool_or(ok) AS algum_ok, count(*) AS tentativas FROM backup_log
               WHERE origem = $2 AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date = $1""", hoje, origem)
        return bool(r["algum_ok"]) or r["tentativas"] >= 3
    except Exception:
        return False


async def rotina_diaria(get_pool) -> None:
    """Roda para sempre: confere a cada 10 min se já passou da hora e se o backup de hoje já saiu."""
    if os.getenv("BACKUP_AUTOMATICO", "1") == "0":
        logger.info("Backup automático desligado (BACKUP_AUTOMATICO=0).")
        return
    await asyncio.sleep(60)
    while True:
        try:
            agora = datetime.now(FUSO)
            pool = await get_pool()
            if pool and agora.hour >= HORA_AUTOMATICA:
                if not await _ja_fez_hoje(pool, "automatico"):
                    await backup_por_email(pool, "automatico")
                from app.services import google_drive as gd
                if gd.configurado() and (await gd.status(pool))["conectado"] and not await _ja_fez_hoje(pool, "drive_automatico"):
                    await backup_no_drive(pool, "drive_automatico")
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.error("Rotina de backup falhou: %s", exc)
        await asyncio.sleep(600)


# ── Backup completo para guardar no computador (.zip) ───────────────────────
LEIA_ME = """BACKUP COMPLETO — MENTORIA TEGO
Gerado em: {quando}

O que tem aqui
  banco-de-dados.json.gz   todas as tabelas do sistema ({tabelas} tabelas, {registros} registros):
                           usuários, simulados, respostas, históricos, turmas, cronogramas,
                           flashcards, agenda, prontuários, configurações e o resto.
  sistema.json             versão do sistema, contagem por tabela e os NOMES das configurações
                           do servidor (os valores secretos não vão no arquivo, por segurança).
  LEIA-ME.txt              este texto.

O sistema não guarda arquivos fora do banco: este .zip é tudo de que se precisa
para recolocar os dados no ar.

Como restaurar (pede ajuda técnica)
  1. Ter o backend rodando apontado para o banco (as tabelas são criadas sozinhas na 1ª subida).
  2. No computador com o código (repositório pepmh2), na pasta backend:
       DATABASE_URL=postgresql://... python tools/restaurar_backup.py CAMINHO/DESTE/ARQUIVO.zip
  3. Digitar RESTAURAR para confirmar. Tudo roda numa transação: se der erro, nada muda.

Cuidado: este arquivo tem dados pessoais de todos os usuários. Guarde em local seu,
com senha no computador, e não compartilhe.
"""


async def gerar_backup_completo(pool) -> tuple[bytes, str, dict]:
    arquivo, cab = await gerar_backup(pool)
    quando = datetime.now(FUSO)
    nomes_config = sorted(k for k in os.environ
                          if k.isupper() and not k.startswith(("RAILWAY_", "PYTHON", "PATH", "HOME", "HOSTNAME", "LANG", "GPG_", "PORT")))
    sistema = {
        "sistema": "MENTORIA_TEGO", "gerado_em": quando.isoformat(),
        "versao_codigo": os.getenv("RAILWAY_GIT_COMMIT_SHA", "")[:7] or os.getenv("BUILD_VERSION", ""),
        "linhas_por_tabela": cab["linhas"], "total_registros": sum(cab["linhas"].values()),
        "configuracoes_do_servidor": nomes_config,
        "observacao": "Valores das configurações não são incluídos. Copie-os do Railway (serviço backend → Variables) se precisar recriar o servidor.",
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("banco-de-dados.json.gz", arquivo, compress_type=zipfile.ZIP_STORED)   # já vem comprimido
        z.writestr("sistema.json", json.dumps(sistema, ensure_ascii=False, indent=2))
        z.writestr("LEIA-ME.txt", LEIA_ME.format(quando=quando.strftime("%d/%m/%Y %H:%M"),
                                                 tabelas=len(cab["linhas"]), registros=sistema["total_registros"]))
    nome = f"backup-completo-mentoria-tego-{quando:%Y-%m-%d-%H%M}.zip"
    return buf.getvalue(), nome, sistema


# ── Diagnóstico: o que a Brevo fez com os e-mails enviados ──────────────────
EVENTO_PT = {
    "requests": "Aceito pela Brevo", "delivered": "Entregue no servidor do Gmail", "opened": "Aberto",
    "clicks": "Link clicado", "deferred": "Atrasado (vai tentar de novo)", "softBounces": "Devolvido (temporário)",
    "hardBounces": "Devolvido (endereço recusou)", "blocked": "BLOQUEADO pela Brevo", "spam": "Marcado como spam",
    "invalid": "Endereço inválido", "error": "Erro na Brevo", "unsubscribed": "Descadastrado", "loadedByProxy": "Aberto (proxy)",
}


def eventos_email(dias: int = 3) -> dict:
    chave = os.getenv("BREVO_API_KEY", os.getenv("SMTP_PASS", ""))
    if not chave:
        return {"ok": False, "detalhe": "BREVO_API_KEY não configurado"}
    try:
        r = httpx.get("https://api.brevo.com/v3/smtp/statistics/events",
                      headers={"api-key": chave, "accept": "application/json"}, timeout=20,
                      params={"email": destino_email(), "days": dias, "limit": 60, "sort": "desc"})
    except Exception as exc:
        return {"ok": False, "detalhe": f"Brevo fora do ar: {exc}"}
    if r.status_code != 200:
        return {"ok": False, "detalhe": f"Brevo respondeu {r.status_code}: {r.text[:200]}"}
    evs = (r.json() or {}).get("events", []) or []
    return {"ok": True, "para": destino_email(), "remetente": os.getenv("SMTP_FROM", os.getenv("SMTP_USER", "mh.cuidarsaude@gmail.com")),
            "eventos": [{"data": e.get("date"), "assunto": e.get("subject"), "evento": e.get("event"),
                         "situacao": EVENTO_PT.get(e.get("event", ""), e.get("event")), "motivo": e.get("reason"),
                         "de": e.get("from"), "message_id": e.get("messageId")} for e in evs]}
