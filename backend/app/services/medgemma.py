"""
Serviço MedGemma 2 — modo dual: Ollama (offline) ou Vertex AI (cloud).
Tenta Ollama primeiro; se indisponível, cai para Vertex AI.
"""
import httpx
import os
from typing import Optional

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "medgemma2")
VERTEX_ENDPOINT = os.getenv("VERTEX_ENDPOINT", "")  # Google Vertex AI endpoint
VERTEX_TOKEN = os.getenv("VERTEX_TOKEN", "")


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


async def gerar_resposta(prompt: str, system: str) -> tuple[str, str]:
    """
    Retorna (texto_resposta, fonte) onde fonte é 'ollama' ou 'vertex'.
    """
    try:
        texto = await _ollama_generate(prompt, system)
        return texto, "ollama"
    except Exception:
        texto = await _vertex_generate(prompt, system)
        return texto, "vertex"
