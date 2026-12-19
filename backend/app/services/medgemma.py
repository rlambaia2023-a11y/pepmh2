"""
Serviço de IA do produto — só Gemini (Google AI Studio). Nenhum outro provedor é chamado.
Falha passageira (sobrecarga, limite por minuto) ganha novas tentativas; se não resolver,
devolve um aviso claro em vez de resposta.
"""
import asyncio
import logging
import os

logger = logging.getLogger(__name__)

GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GEMMA_MODEL = os.getenv("GEMMA_MODEL", "gemini-3.5-flash-lite")

ESPERAS_S = (1.5, 4)                          # pausa antes da 2ª e da 3ª tentativa
CODIGOS_PASSAGEIROS = {429, 500, 502, 503, 504}

_MSG_UNAVAILABLE = (
    "⚠️ A IA (Gemini) não respondeu agora. Nada foi gerado: tente de novo em alguns minutos."
)


async def com_novas_tentativas(chamada):
    """Executa chamada() e repete só quando o erro do Gemini é passageiro."""
    for espera in (*ESPERAS_S, None):
        try:
            return await chamada()
        except Exception as e:
            if espera is None or getattr(e, "code", None) not in CODIGOS_PASSAGEIROS:
                raise
            logger.warning("Gemini falhou (%s); nova tentativa em %ss", getattr(e, "code", "?"), espera)
            await asyncio.sleep(espera)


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


async def gerar_resposta(prompt: str, system: str, max_tokens: int = 2048, json_mode: bool = False) -> tuple[str, str]:
    """
    Retorna (texto_resposta, fonte) onde fonte é 'gemini' ou 'unavailable'.
    Nunca lança exceção — se o Gemini não responder, devolve o aviso estruturado.
    """
    try:
        texto = await com_novas_tentativas(lambda: _gemini_generate(prompt, system, max_tokens, json_mode))
        return texto, "gemini"
    except Exception as e:
        logger.error("Gemini indisponível: %s", e)
    return _MSG_UNAVAILABLE, "unavailable"
