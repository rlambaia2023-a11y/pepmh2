# Backend de teste na porta 8077 que grava os e-mails em arquivo em vez de enviar (EMAILS_JSONL, padrão ./emails.jsonl).
import json, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app.services.email as em
def fake(to, subject, html):
    with open(os.getenv("EMAILS_JSONL", "emails.jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps({"to": to, "subject": subject, "html": html}) + "\n")
    return True, "fake"
em.enviar_email = fake
import uvicorn
from app.main import app
uvicorn.run(app, port=int(os.getenv("PORT", "8077")), log_level="warning")
