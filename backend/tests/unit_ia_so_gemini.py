# IA do produto: só Gemini, com novas tentativas em falha passageira. Não chama a internet.
import asyncio, pathlib, sys
RAIZ = pathlib.Path(__file__).resolve().parents[1]; sys.path.insert(0, str(RAIZ))
import app.services.medgemma as m
m.ESPERAS_S = (0, 0); ok = fail = 0


def check(n, cond, extra=""):
    global ok, fail
    if cond: ok += 1; print("  ✔", n)
    else: fail += 1; print("  ✘", n, extra)


class Erro(Exception):
    def __init__(self, code): self.code = code; super().__init__(code)


def roda(*respostas):
    fila, n = list(respostas), [0]
    async def falso(*a):
        n[0] += 1; r = fila.pop(0)
        if isinstance(r, Exception): raise r
        return r
    m._gemini_generate = falso
    return (*asyncio.run(m.gerar_resposta("p", "s")), n[0])


check("resposta normal em 1 chamada", roda("oi") == ("oi", "gemini", 1))
check("503 e depois 429: responde na 3ª", roda(Erro(503), Erro(429), "oi") == ("oi", "gemini", 3))
t, fonte, n = roda(Erro(503), Erro(503), Erro(503)); check("503 sem parar: avisa, sem outro provedor", fonte == "unavailable" and n == 3 and "Nada foi gerado" in t)
check("chave inválida (400) não insiste", roda(Erro(400))[1:] == ("unavailable", 1))
codigo = "".join(p.read_text(encoding="utf-8").lower() for p in (RAIZ / "app").rglob("*.py")) + (RAIZ / "requirements.txt").read_text(encoding="utf-8").lower()
check("nenhum código chama Claude ou OpenAI", not any(x in codigo for x in ("anthropic", "claude", "openai")))
print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
