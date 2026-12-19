"""
Envio dos backups para o Google Drive do master (OAuth do Google, escopo drive.file).

drive.file só dá acesso aos arquivos que o próprio sistema cria: ele não enxerga o resto do Drive.
Configuração no Railway: GOOGLE_DRIVE_CLIENT_ID e GOOGLE_DRIVE_CLIENT_SECRET (cliente OAuth "Aplicativo da Web").
A chave de acesso (refresh token) fica em config_sistema, criptografada com o JWT_SECRET.
"""
import base64
import hashlib
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
import jwt
from jwt import PyJWTError as JWTError

logger = logging.getLogger(__name__)

CLIENT_ID = os.getenv("GOOGLE_DRIVE_CLIENT_ID", "").strip()
CLIENT_SECRET = os.getenv("GOOGLE_DRIVE_CLIENT_SECRET", "").strip()
_dominio = os.getenv("RAILWAY_PUBLIC_DOMAIN", "backend-production-d6519479.up.railway.app")
REDIRECT_URI = os.getenv("GOOGLE_DRIVE_REDIRECT") or f"https://{_dominio}/api/admin/backup/google/callback"
ESCOPOS = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email openid"
NOME_PASTA = os.getenv("GOOGLE_DRIVE_PASTA", "Backups TEGO AprovaIA")
MANTER = int(os.getenv("GOOGLE_DRIVE_MANTER", "30") or 30)     # quantos backups guardar na pasta


async def _http(metodo: str, url: str, **kw):
    async with httpx.AsyncClient(timeout=kw.pop("timeout", 30)) as c:
        return await c.request(metodo, url, **kw)


def _segredo() -> str:
    return os.getenv("JWT_SECRET") or os.getenv("SECRET_KEY") or ""


def configurado() -> bool:
    return bool(CLIENT_ID and CLIENT_SECRET and _segredo())


def _fernet() -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(("gdrive:" + _segredo()).encode()).digest()))


# ── estado guardado no banco ────────────────────────────────────────────────
async def _ler(pool, chave: str):
    return await pool.fetchval("SELECT valor FROM config_sistema WHERE chave = $1", chave)


async def _gravar(pool, chave: str, valor) -> None:
    if valor is None:
        await pool.execute("DELETE FROM config_sistema WHERE chave = $1", chave)
    else:
        await pool.execute(
            """INSERT INTO config_sistema (chave, valor, atualizado_em) VALUES ($1, $2, NOW())
               ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = NOW()""", chave, valor)


async def status(pool) -> dict:
    conta = await _ler(pool, "gdrive_conta")
    pasta = await _ler(pool, "gdrive_pasta_id")
    return {"configurado": configurado(), "conectado": bool(conta and await _ler(pool, "gdrive_token")),
            "conta": conta, "pasta_link": f"https://drive.google.com/drive/folders/{pasta}" if pasta else None,
            "redirect_uri": REDIRECT_URI}


async def desconectar(pool) -> None:
    token = await _refresh_token(pool)
    if token:
        try:   # revoga no Google também
            await _http("POST", "https://oauth2.googleapis.com/revoke", data={"token": token}, timeout=15)
        except Exception:
            pass
    for k in ("gdrive_token", "gdrive_conta", "gdrive_pasta_id"):
        await _gravar(pool, k, None)


async def _refresh_token(pool):
    cifrado = await _ler(pool, "gdrive_token")
    if not cifrado:
        return None
    try:
        return _fernet().decrypt(cifrado.encode()).decode()
    except InvalidToken:
        logger.error("Token do Google Drive não pôde ser lido (o JWT_SECRET mudou?). Conecte o Drive de novo.")
        return None


# ── autorização ─────────────────────────────────────────────────────────────
def url_autorizacao(admin_id: str) -> str:
    state = jwt.encode({"gdrive": str(admin_id), "exp": datetime.now(timezone.utc) + timedelta(minutes=15)},
                       _segredo(), algorithm="HS256")
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": CLIENT_ID, "redirect_uri": REDIRECT_URI, "response_type": "code", "scope": ESCOPOS,
        "access_type": "offline", "prompt": "consent", "include_granted_scopes": "true", "state": state})


def validar_state(state: str):
    try:
        return jwt.decode(state, _segredo(), algorithms=["HS256"]).get("gdrive")
    except JWTError:
        return None


async def concluir_autorizacao(pool, code: str) -> str:
    r = await _http("POST", "https://oauth2.googleapis.com/token", timeout=20, data={
        "code": code, "client_id": CLIENT_ID, "client_secret": CLIENT_SECRET,
        "redirect_uri": REDIRECT_URI, "grant_type": "authorization_code"})
    if r.status_code != 200:
        raise RuntimeError(f"Google recusou a autorização: {r.text[:200]}")
    tok = r.json()
    if not tok.get("refresh_token"):
        raise RuntimeError("O Google não devolveu a chave permanente. Remova o acesso em myaccount.google.com/permissions e conecte de novo.")
    info = (await _http("GET", "https://www.googleapis.com/oauth2/v3/userinfo",
                        headers={"Authorization": f"Bearer {tok['access_token']}"}, timeout=15)).json()
    await _gravar(pool, "gdrive_token", _fernet().encrypt(tok["refresh_token"].encode()).decode())
    await _gravar(pool, "gdrive_conta", info.get("email", "conta Google"))
    await _gravar(pool, "gdrive_pasta_id", None)
    await _pasta(pool, tok["access_token"])
    return info.get("email", "")


# ── Drive ───────────────────────────────────────────────────────────────────
async def _access_token(pool) -> str:
    rt = await _refresh_token(pool)
    if not rt:
        raise RuntimeError("Google Drive não conectado.")
    r = await _http("POST", "https://oauth2.googleapis.com/token", timeout=20, data={
        "client_id": CLIENT_ID, "client_secret": CLIENT_SECRET, "refresh_token": rt, "grant_type": "refresh_token"})
    if r.status_code != 200:
        raise RuntimeError(f"Acesso ao Drive expirou ou foi removido; conecte de novo ({r.text[:120]})")
    return r.json()["access_token"]


async def _pasta(pool, at: str) -> str:
    h = {"Authorization": f"Bearer {at}"}
    pid = await _ler(pool, "gdrive_pasta_id")
    if pid:
        r = await _http("GET", f"https://www.googleapis.com/drive/v3/files/{pid}", params={"fields": "id,name,trashed"}, headers=h, timeout=20)
        if r.status_code == 200 and not r.json().get("trashed"):
            if r.json().get("name") != NOME_PASTA:   # sistema mudou de nome: renomeia a pasta que ele mesmo criou
                try:
                    await _http("PATCH", f"https://www.googleapis.com/drive/v3/files/{pid}", headers=h, timeout=20, json={"name": NOME_PASTA})
                except Exception as exc:
                    logger.warning("Não foi possível renomear a pasta do Drive: %s", exc)
            return pid
    r = await _http("POST", "https://www.googleapis.com/drive/v3/files", headers=h, timeout=20,
                   json={"name": NOME_PASTA, "mimeType": "application/vnd.google-apps.folder"})
    r.raise_for_status()
    pid = r.json()["id"]
    await _gravar(pool, "gdrive_pasta_id", pid)
    return pid


async def enviar(pool, arquivo: bytes, nome: str) -> dict:
    at = await _access_token(pool)
    pasta = await _pasta(pool, at)
    h = {"Authorization": f"Bearer {at}"}
    meta = json.dumps({"name": nome, "parents": [pasta]})
    fronteira = "backup_aprova_tego"
    corpo = (f"--{fronteira}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n"
             f"--{fronteira}\r\nContent-Type: application/gzip\r\n\r\n").encode() + arquivo + f"\r\n--{fronteira}--".encode()
    r = await _http("POST", "https://www.googleapis.com/upload/drive/v3/files",
                   params={"uploadType": "multipart", "fields": "id,name,webViewLink"},
                   headers={**h, "Content-Type": f"multipart/related; boundary={fronteira}"}, content=corpo, timeout=120)
    if r.status_code not in (200, 201):
        raise RuntimeError(f"Drive recusou o arquivo: {r.status_code} {r.text[:200]}")
    enviado = r.json()
    # guarda só os MANTER mais recentes (o sistema só mexe nos arquivos que ele mesmo criou)
    try:
        lst = (await _http("GET", "https://www.googleapis.com/drive/v3/files", headers=h, timeout=20, params={
            "q": f"'{pasta}' in parents and trashed = false", "orderBy": "createdTime desc",
            "fields": "files(id,name)", "pageSize": 200})).json().get("files", [])
        for f in lst[MANTER:]:
            await _http("DELETE", f"https://www.googleapis.com/drive/v3/files/{f['id']}", headers=h, timeout=20)
    except Exception as exc:
        logger.warning("Limpeza de backups antigos no Drive falhou: %s", exc)
    return enviado
