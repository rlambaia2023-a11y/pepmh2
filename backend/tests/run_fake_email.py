import json, sys
sys.path.insert(0, "/home/claude/pepmh2/backend")
import app.services.email as em
def fake(to, subject, html):
    with open("/home/claude/tests/emails.jsonl", "a") as f:
        f.write(json.dumps({"to": to, "subject": subject, "html": html}) + "\n")
    return True, "fake"
em.enviar_email = fake
import uvicorn
from app.main import app
uvicorn.run(app, port=8077, log_level="warning")
