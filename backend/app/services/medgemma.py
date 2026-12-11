"""
Serviço MedGemma 2 — modo tri: Ollama (offline) → Vertex AI (cloud) → Claude API (fallback).
Ordem de tentativa: Ollama → Vertex AI → Claude. Se nenhum disponível, retorna aviso estruturado.
"""
import httpx
import os
import logging
from typing import Optional

logger = logging.getLogger(__name__)

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "medgemma2")
VERTEX_ENDPOINT = os.getenv("VERTEX_ENDPOINT", "")
VERTEX_TOKEN = os.getenv("VERTEX_TOKEN", "")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-5")

_MSG_UNAVAILABLE = (
    "⚠️ Serviço de IA não disponível neste ambiente. "
    "Configure OLLAMA_URL (Ollama local), VERTEX_ENDPOINT+VERTEX_TOKEN (Vertex AI) "
    "ou ANTHROPIC_API_KEY (Claude) para ativar análises clínicas com IA."
)


async def _ollama_generate(prompt: str, system: str) -> str:
    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "system": system,
                "stream": False,
                "options": {"temperature": 0.2, "num_predict": 1024},
            },
        )
        resp.raise_for_status()
        return resp.json()["response"]


async def _vertex_generate(prompt: str, system: str) -> str:
    if not VERTEX_ENDPOINT or not VERTEX_TOKEN:
        raise RuntimeError("Vertex AI não configurado.")
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            VERTEX_ENDPOINT,
            headers={"Authorization": f"Bearer {VERTEX_TOKEN}"},
            json={"instances": [{"content": f"{system}\n\n{prompt}"}]},
        )
        resp.raise_for_status()
        return resp.json()["predictions"][0]["content"]


async def _claude_generate(prompt: str, system: str) -> str:
    if not ANTHROPIC_API_KEY:
        raise RuntimeError("ANTHROPIC_API_KEY não configurado.")
    import anthropic
    client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
    msg = await client.messages.create(
        model=CLAUDE_MODEL,
        max_tokens=1024,
        system=system,
        messages=[{"role": "user", "content": prompt}],
    )
    return msg.content[0].text


async def gerar_resposta(prompt: str, system: str) -> tuple[str, str]:
    """
    Retorna (texto_resposta, fonte) onde fonte é 'ollama', 'vertex', 'claude' ou 'unavailable'.
    Nunca lança exceção — faz fallback gracioso para mensagem estruturada.
    """
    # 1. Tenta Ollama (uso local com MedGemma 2)
    try:
        texto = await _ollama_generate(prompt, system)
        return texto, "ollama"
    except Exception:
        pass

    # 2. Tenta Vertex AI
    try:
        texto = await _vertex_generate(prompt, system)
        return texto, "vertex"
    except Exception:
        pass

    # 3. Tenta Claude API como fallback cloud
    try:
        texto = await _claude_generate(prompt, system)
        return texto, "claude"
    except Exception as e:
        logger.error("Claude fallback falhou: %s", e)

    # 4. Nenhum backend disponível — retorna aviso em vez de 500
    return _MSG_UNAVAILABLE, "unavailable"
