"""
Serviço Gemini — ordem: Google AI Studio (Gemini 3.5 Flash Lite) → Claude API (fallback).
Sem instalação local necessária: Google AI Studio basta para uso em celulares.
"""
import httpx
import os
import logging

logger = logging.getLogger(__name__)

GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GEMMA_MODEL = os.getenv("GEMMA_MODEL", "gemini-3.5-flash-lite")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "gemma2")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-haiku-5-5")

_MSG_UNAVAILABLE = (
    "⚠️ Serviço de IA não disponível. "
    "Configure GOOGLE_API_KEY (Google AI Studio) no Railway para ativar análises clínicas com Gemini."
)


async def _gemini_generate(prompt: str, system: str, max_tokens: int = 2048, json_mode: bool = False) -> str:
    """Google AI Studio — usa google.genai SDK (substitui google.generativeai deprecado)."""
    if not GOOGLE_API_KEY:
        raise RuntimeError("GOOGLE_API_KEY não configurado.")
    from google import genai
    from google.genai import types
    client = genai.Client(api_key=GOOGLE_API_KEY)
    response = await client.aio.models.generate_content(
        model=GEMMA_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system,
            temperature=0.4 if json_mode else 0.2,
            max_output_tokens=max_tokens,
            **({"response_mime_type": "application/json"} if json_mode else {}),
        ),
    )
    if not (response.text or "").strip():
        raise RuntimeError("Gemini devolveu resposta vazia (possível bloqueio de conteúdo).")
    return response.text


async def _ollama_generate(prompt: str, system: str, max_tokens: int = 1024) -> str:
    async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=3.0)) as client:
        resp = await client.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "system": system,
                "stream": False,
                "options": {"temperature": 0.2, "num_predict": max_tokens},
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
        max_tokens=8192,
        system=system,
        messages=[{"role": "user", "content": prompt}],
    )
    # Claude 5.5+ pode retornar ThinkingBlock antes do TextBlock — pega o primeiro texto
    for block in msg.content:
        if getattr(block, "type", "") == "text":
            return block.text
    tipos = [getattr(b, "type", "?") for b in msg.content]
    raise RuntimeError(f"Sem TextBlock na resposta Claude. Blocos: {tipos}")


async def gerar_resposta(prompt: str, system: str, max_tokens: int = 2048, json_mode: bool = False) -> tuple[str, str]:
    """
    Retorna (texto_resposta, fonte) onde fonte é 'gemini', 'ollama', 'claude' ou 'unavailable'.
    Nunca lança exceção — faz fallback gracioso para mensagem estruturada.
    """
    # 1. Google AI Studio — Gemma 2 cloud (funciona em celular, sem instalação)
    try:
        texto = await _gemini_generate(prompt, system, max_tokens, json_mode)
        return texto, "gemini"
    except Exception as e:
        logger.warning("Gemini indisponível: %s", e)

    # 2. Ollama local (fallback para uso offline em desktop)
    try:
        texto = await _ollama_generate(prompt, system, max_tokens)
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
