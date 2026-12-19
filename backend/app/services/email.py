"""
Envio de e-mail pela Brevo.

1º tenta a API HTTP da Brevo (3 tentativas com espera crescente).
Se falhar, tenta o SMTP da Brevo (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS) como reserva.
Devolve (ok, detalhe) para quem chamou poder avisar o usuário.
"""
import logging
import os
import smtplib
import time
from email.mime.text import MIMEText
from email.utils import formataddr

import httpx

logger = logging.getLogger(__name__)

BREVO_API_KEY = os.getenv("BREVO_API_KEY", os.getenv("SMTP_PASS", ""))
REMETENTE = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", "mh.cuidarsaude@gmail.com"))
NOME_REMETENTE = "TEGO AprovaIA"
SMTP_HOST = os.getenv("SMTP_HOST", "smtp-relay.brevo.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587") or 587)
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")


def _via_api(to: str, subject: str, html: str) -> tuple[bool, str]:
    if not BREVO_API_KEY:
        return False, "BREVO_API_KEY não configurado"
    ultimo = ""
    for tentativa, espera in enumerate((0, 2, 5), start=1):
        if espera:
            time.sleep(espera)
        try:
            r = httpx.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json", "accept": "application/json"},
                json={"sender": {"name": NOME_REMETENTE, "email": REMETENTE},
                      "to": [{"email": to}], "subject": subject, "htmlContent": html},
                timeout=httpx.Timeout(25.0, connect=10.0),
            )
            if r.status_code in (200, 201, 202):
                return True, f"API Brevo ok (tentativa {tentativa})"
            ultimo = f"API Brevo {r.status_code}: {r.text[:200]}"
            if r.status_code in (400, 401, 403):     # erro de chave/remetente: repetir não adianta
                break
        except Exception as exc:
            ultimo = f"API Brevo falhou: {exc}"
        logger.warning("E-mail para %s, tentativa %s: %s", to, tentativa, ultimo)
    return False, ultimo


def _via_smtp(to: str, subject: str, html: str) -> tuple[bool, str]:
    if not (SMTP_USER and SMTP_PASS):
        return False, "SMTP não configurado"
    try:
        msg = MIMEText(html, "html", "utf-8")
        msg["Subject"] = subject
        msg["From"] = formataddr((NOME_REMETENTE, REMETENTE))
        msg["To"] = to
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as s:
            s.starttls()
            s.login(SMTP_USER, SMTP_PASS)
            s.sendmail(REMETENTE, [to], msg.as_string())
        return True, "SMTP Brevo ok"
    except Exception as exc:
        return False, f"SMTP falhou: {exc}"


def enviar_email(to: str, subject: str, html: str) -> tuple[bool, str]:
    """Bloqueante — chame com asyncio.to_thread() dentro de rotas async."""
    ok, det = _via_api(to, subject, html)
    if not ok:
        ok2, det2 = _via_smtp(to, subject, html)
        if ok2:
            ok, det = True, f"{det2} (API: {det})"
        else:
            det = f"{det} | {det2}"
    (logger.warning if ok else logger.error)("E-mail '%s' para %s: %s", subject, to, det)
    return ok, det


def moldura(titulo: str, corpo_html: str) -> str:
    return f"""<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;border:1px solid #eee;border-radius:12px;overflow:hidden">
  <div style="background:#c73b82;color:#fff;padding:16px 20px;font-weight:bold;font-size:18px">TEGO AprovaIA</div>
  <div style="padding:20px;color:#222;line-height:1.6"><h2 style="margin-top:0;color:#8b1a5a;font-size:18px">{titulo}</h2>{corpo_html}</div>
  <div style="padding:12px 20px;font-size:12px;color:#888;border-top:1px solid #eee">TEGO AprovaIA — Use seu tempo a seu favor<br>Ideia e Criação: HarrisonCosta@2026 · Estamos em evolução: críticas e dúvidas: mh.cuidarsaude@gmail.com<br>Colaboração: Dra. Mayara Miranda / Dra. Mila Herrera</div>
</div>"""
