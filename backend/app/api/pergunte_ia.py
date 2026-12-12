"""
Pergunte à IA — página exclusiva de professores, mentores e admin.

O docente faz qualquer pergunta de Ginecologia e Obstetrícia e a IA responde
cruzando fontes: busca na web (diretrizes FEBRASGO, Ministério da Saúde, ACOG,
RCOG, OMS, literatura), compara o que cada uma diz e aponta divergências.

Ordem de tentativa:
  1. Gemini com Google Search (respostas com fontes reais)
  2. Claude com busca na web (mesma ideia, outro provedor)
  3. IA sem busca (resposta marcada como "sem conferência na web")
"""
import json
import logging
import os

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.auth import get_usuario_atual
from app.services.db import get_pool
from app.services.historico import ROLES_DOCENTES
from app.services.medgemma import gerar_resposta

logger = logging.getLogger(__name__)
router = APIRouter()

GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GEMMA_MODEL = os.getenv("GEMMA_MODEL", "gemini-3.5-flash-lite")
PERGUNTE_IA_MODEL = os.getenv("PERGUNTE_IA_MODEL", GEMMA_MODEL)
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-haiku-5-5")

SYSTEM_PERGUNTE_IA = """Você é uma ginecologista e obstetra experiente, preceptora de residência e banca do TEGO (FEBRASGO).
Quem pergunta é um professor ou mentor de GO: fale de colega para colega, com linguagem técnica correta,
mas natural e humana, como numa conversa de corredor do hospital. Nada de frases feitas de IA.

Seu trabalho é responder dúvidas de Ginecologia e Obstetrícia CRUZANDO INFORMAÇÕES:
- Pesquise e compare pelo menos duas fontes confiáveis: FEBRASGO (protocolos e manuais), Ministério da Saúde,
  ACOG, RCOG, OMS, SOGC, NICE, sociedades brasileiras afins e artigos/revisões recentes.
- Diga onde as fontes concordam e, principalmente, onde divergem (doses, pontos de corte, idade, conduta),
  e qual posição costuma ser cobrada no TEGO / usada no Brasil.
- Se a informação for incerta, controversa ou tiver mudado recentemente, deixe isso claro.
- Nunca invente referência, número, dose ou estudo. Se não tiver certeza, diga que não tem.
- Se a pergunta não for de GO, responda em uma frase que esta página é só para Ginecologia e Obstetrícia.

Formato (Markdown simples, sem tabelas largas):
**Resposta direta** — 2 a 4 frases que já resolvem a dúvida.
**Cruzando as fontes** — o que cada diretriz/fonte diz, em tópicos curtos, citando o nome da fonte e o ano quando souber.
**Divergências e pegadinhas** — onde as fontes discordam e o que costuma cair em prova.
**Na prática** — conduta resumida, como se explicasse para o residente.
Português do Brasil."""


def require_docente(usuario=Depends(get_usuario_atual)):
    if usuario["role"] not in ROLES_DOCENTES:
        raise HTTPException(status_code=403, detail="Página exclusiva para professores e mentores.")
    return usuario


class Turno(BaseModel):
    pergunta: str = Field(..., max_length=4000)
    resposta: str = Field(..., max_length=20000)


class PerguntaReq(BaseModel):
    pergunta: str = Field(..., min_length=3, max_length=4000)
    historico: list[Turno] = Field(default_factory=list)


def _montar_prompt(req: PerguntaReq) -> str:
    partes = []
    anteriores = req.historico[-3:]
    if anteriores:
        partes.append("Contexto da conversa até aqui (use só se a nova pergunta depender dele):")
        for t in anteriores:
            partes.append(f"Professor perguntou: {t.pergunta.strip()}")
            partes.append(f"Você respondeu: {t.resposta.strip()[:3000]}")
        partes.append("")
    partes.append(f"Nova pergunta do professor: {req.pergunta.strip()}")
    return "\n".join(partes)


def _dedup(fontes: list[dict]) -> list[dict]:
    vistas, saida = set(), []
    for f in fontes:
        url = (f.get("url") or "").strip()
        if not url or url in vistas:
            continue
        vistas.add(url)
        saida.append({"titulo": (f.get("titulo") or url)[:200], "url": url})
    return saida[:12]


async def _gemini_com_busca(prompt: str) -> tuple[str, list[dict]]:
    if not GOOGLE_API_KEY:
        raise RuntimeError("GOOGLE_API_KEY não configurado.")
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=GOOGLE_API_KEY)
    resp = await client.aio.models.generate_content(
        model=PERGUNTE_IA_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PERGUNTE_IA,
            temperature=0.2,
            max_output_tokens=4096,
            tools=[types.Tool(google_search=types.GoogleSearch())],
        ),
    )
    texto = (resp.text or "").strip()
    if not texto:
        raise RuntimeError("Gemini devolveu resposta vazia.")
    fontes: list[dict] = []
    try:
        meta = resp.candidates[0].grounding_metadata
        for ch in (getattr(meta, "grounding_chunks", None) or []):
            web = getattr(ch, "web", None)
            if web and getattr(web, "uri", None):
                fontes.append({"titulo": getattr(web, "title", None) or web.uri, "url": web.uri})
    except Exception:  # sem metadados de busca: segue só com o texto
        pass
    return texto, _dedup(fontes)


async def _claude_com_busca(prompt: str) -> tuple[str, list[dict]]:
    if not ANTHROPIC_API_KEY:
        raise RuntimeError("ANTHROPIC_API_KEY não configurado.")
    import anthropic

    client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
    msg = await client.messages.create(
        model=CLAUDE_MODEL,
        max_tokens=4096,
        system=SYSTEM_PERGUNTE_IA,
        tools=[{"type": "web_search_20250305", "name": "web_search", "max_uses": 5}],
        messages=[{"role": "user", "content": prompt}],
    )
    textos, fontes = [], []
    for bloco in msg.content:
        if getattr(bloco, "type", "") != "text":
            continue
        textos.append(bloco.text)
        for c in (getattr(bloco, "citations", None) or []):
            url = getattr(c, "url", None)
            if url:
                fontes.append({"titulo": getattr(c, "title", None) or url, "url": url})
    texto = "".join(textos).strip()
    if not texto:
        raise RuntimeError("Claude devolveu resposta vazia.")
    return texto, _dedup(fontes)


async def responder(req: PerguntaReq) -> dict:
    prompt = _montar_prompt(req)

    try:
        texto, fontes = await _gemini_com_busca(prompt)
        return {"resposta": texto, "fontes": fontes, "origem": "gemini+busca", "conferida_na_web": True}
    except Exception as exc:
        logger.warning("Pergunte à IA — Gemini com busca falhou: %s", exc)

    try:
        texto, fontes = await _claude_com_busca(prompt)
        return {"resposta": texto, "fontes": fontes, "origem": "claude+busca", "conferida_na_web": True}
    except Exception as exc:
        logger.warning("Pergunte à IA — Claude com busca falhou: %s", exc)

    texto, origem = await gerar_resposta(prompt, SYSTEM_PERGUNTE_IA, max_tokens=4096)
    if origem == "unavailable":
        raise HTTPException(503, "O serviço de IA está fora do ar agora. Tente de novo em alguns minutos.")
    return {"resposta": texto, "fontes": [], "origem": origem, "conferida_na_web": False}


@router.post("/perguntar")
async def perguntar(req: PerguntaReq, usuario=Depends(require_docente)):
    if not req.pergunta.strip():
        raise HTTPException(400, "Escreva a sua pergunta.")
    r = await responder(req)

    pool = await get_pool()
    if pool:
        try:
            row = await pool.fetchrow(
                """INSERT INTO pergunte_ia (usuario_id, pergunta, resposta, fontes, origem)
                   VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id, created_at""",
                usuario["id"], req.pergunta.strip(), r["resposta"], json.dumps(r["fontes"]), r["origem"],
            )
            r["id"] = str(row["id"])
            r["created_at"] = row["created_at"].isoformat()
        except Exception as exc:
            logger.warning("Pergunta não salva no histórico: %s", exc)
    return r


@router.get("/historico")
async def historico(limite: int = 30, usuario=Depends(require_docente)):
    pool = await get_pool()
    if not pool:
        return {"itens": []}
    limite = max(1, min(limite, 100))
    rows = await pool.fetch(
        """SELECT id, pergunta, resposta, fontes, origem, created_at
             FROM pergunte_ia WHERE usuario_id = $1
            ORDER BY created_at DESC LIMIT $2""",
        usuario["id"], limite,
    )
    itens = []
    for r in rows:
        fontes = r["fontes"]
        if isinstance(fontes, str):
            try:
                fontes = json.loads(fontes)
            except Exception:
                fontes = []
        itens.append({
            "id": str(r["id"]), "pergunta": r["pergunta"], "resposta": r["resposta"],
            "fontes": fontes or [], "origem": r["origem"],
            "conferida_na_web": bool(r["origem"] and "busca" in r["origem"]),
            "created_at": r["created_at"].isoformat(),
        })
    return {"itens": itens}


@router.delete("/historico/{item_id}")
async def apagar(item_id: str, usuario=Depends(require_docente)):
    pool = await get_pool()
    if not pool:
        raise HTTPException(503, "Banco indisponível")
    try:
        res = await pool.execute(
            "DELETE FROM pergunte_ia WHERE id = $1::uuid AND usuario_id = $2", item_id, usuario["id"])
    except Exception:
        raise HTTPException(400, "Item inválido")
    if res.endswith(" 0"):
        raise HTTPException(404, "Pergunta não encontrada")
    return {"ok": True}
