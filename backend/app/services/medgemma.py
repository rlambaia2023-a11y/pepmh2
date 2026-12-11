"""
Serviço Gemma 2 — ordem: Google AI (Gemma 2 cloud) → Ollama (local) → Claude API (fallback).
Sem instalação local necessária: Google AI Studio basta para uso em celulares.
"""
import httpx
import os
import logging

logger = logging.getLogger(__name__)

GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GEMMA_MODEL = os.getenv("GEMMA_MODEL", "gemini-3.8-flash")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "gemma2")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-5-20251205")

_MSG_UNAVAILABLE = (
    "⚠️ Serviço de IA não disponível. "
    "Configure GOOGLE_API_KEY (Google AI Studio) no Railway para ativar o Gemma 2."
)


async def _gemini_generate(prompt: str, system: str) -> str:
    """Google AI Studio — suporta gemma-2-27b-it, gemma-2-9b-it, gemini-2.0-flash etc."""
    if not GOOGLE_API_KEY:
        raise RuntimeError("GOOGLE_API_KEY não configurado.")
    import google.generativeai as genai
    genai.configure(api_key=GOOGLE_API_KEY)
    model = genai.GenerativeModel(
        model_name=GEMMA_MODEL,
        system_instruction=system,
        generation_config={"temperature": 0.2, "max_output_tokens": 1024},
    )
    resp = await model.generate_content_async(prompt)
    return resp.text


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
    Retorna (texto_resposta, fonte) onde fonte é 'gemini', 'ollama', 'claude' ou 'unavailable'.
    Nunca lança exceção — faz fallback gracioso para mensagem estruturada.
    """
    # 1. Google AI Studio — Gemma 2 cloud (funciona em celular, sem instalação)
    try:
        texto = await _gemini_generate(prompt, system)
        return texto, "gemini"
    except Exception as e:
        logger.warning("Gemini/Gemma 2 indisponível: %s", e)

    # 2. Ollama local (fallback para uso offline em desktop)
    try:
        texto = await _ollama_generate(prompt, system)
        return texto, "ollama"
    except Exception:
        pass

    # 3. Claude API como último fallback
    try:
        texto = await _claude_generate(prompt, system)
        return texto, "claude"
    except Exception as e:
        logger.error("Claude fallback falhou: %s", e)

    return _MSG_UNAVAILABLE, "unavailable"
