"""Validação de links de videochamada externos (Google Meet)."""
import re
from typing import Optional

from fastapi import HTTPException

_MEET = re.compile(r"^(?:https?://)?meet\.google\.com/([a-z]{3}-[a-z]{4}-[a-z]{3}|lookup/[A-Za-z0-9_-]+)(?:[/?#].*)?$", re.I)


def normalizar_link_meet(link: Optional[str]) -> Optional[str]:
    """Aceita 'meet.google.com/abc-defg-hij' com ou sem https; devolve a URL limpa ou None."""
    if link is None or not link.strip():
        return None
    m = _MEET.match(link.strip())
    if not m:
        raise HTTPException(400, "Cole o link de uma reunião do Google Meet (ex.: https://meet.google.com/abc-defg-hij).")
    return f"https://meet.google.com/{m.group(1).lower() if '-' in m.group(1) else m.group(1)}"
