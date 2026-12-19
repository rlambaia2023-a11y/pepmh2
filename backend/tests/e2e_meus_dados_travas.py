"""Meus dados (nome, senha, e-mail, biometria) e travas do Admin. Só dados fictícios.
Suba o backend com tests/run_fake_email.py (DOCS_PUBLICAS=1, MASTER_EMAIL=admin@teste.com, MASTER_SENHA=Admin123).
DATABASE_URL, EMAILS_JSONL e JWT_SECRET precisam ser os mesmos do backend. Use só banco de teste: o Master fica inativo por instantes."""
import asyncio, json, os, re, sys, uuid
import asyncpg, httpx

c = httpx.Client(base_url=os.getenv("BASE_URL", "http://localhost:8077"), timeout=60)
falhas, total = [], 0
def t(nome, cond, extra=""):
    global total
    total += 1
    print("  ✔" if cond else "  ✘", nome, "" if cond else str(extra)[:300])
    if not cond: falhas.append(nome)
def login(e, s="Senha123"): return c.post("/api/auth/login", json={"email": e, "senha": s})
def cab(r): return {"Authorization": "Bearer " + r.json()["access_token"]}
def novo(): return f"u{uuid.uuid4().hex[:8]}@t.com"
def sql(q, *args):
    async def f():
        con = await asyncpg.connect(os.environ["DATABASE_URL"])
        try: return await con.fetch(q, *args)
        finally: await con.close()
    return asyncio.run(f())
def codigo(para):
    with open(os.environ["EMAILS_JSONL"], encoding="utf-8") as f:
        for e in reversed([json.loads(x) for x in f]):
            if e["to"] == para and (m := re.match(r"(\d{6}) é o seu código", e["subject"])): return m.group(1)
U, D = "/api/admin/usuarios", "/api/meus-dados"
M = cab(login("admin@teste.com", "Admin123"))
def criar(role, nome=None):
    e = novo()
    r = c.post(U, headers=M, json={"nome": nome or f"Teste {role}", "email": e, "senha": "Senha123", "role": role})
    return r.json()["id"], e, cab(login(e))
def ativo(i): return sql("SELECT ativo, role FROM usuarios WHERE id = $1::uuid", i)[0]

print("1) Travas do Admin")
(a, ea, HA), (b, eb, HB) = criar("admin"), criar("admin")
al, eal, AL = criar("aluno")
t("desativar a si mesmo é recusado", (r := c.patch(f"{U}/{a}", headers=HA, json={"ativo": False})).status_code == 400 and "própria conta" in r.text, r.text)
t("rebaixar a si mesmo é recusado", c.patch(f"{U}/{a}", headers=HA, json={"role": "aluno"}).status_code == 400)
t("rejeitar e excluir a si mesmo são recusados", c.post(f"{U}/{a}/rejeitar", headers=HA).status_code == 400 and c.delete(f"{U}/{a}", headers=HA).status_code == 400)
t("a conta segue ativa e admin", tuple(ativo(a)) == (True, "admin"))
mid = login("admin@teste.com", "Admin123").json()["id"]
t("Master não se desativa", c.patch(f"{U}/{mid}", headers=M, json={"ativo": False}).status_code == 400 and ativo(mid)["ativo"])
t("usuário inexistente 404", c.patch(f"{U}/{uuid.uuid4()}", headers=M, json={"ativo": False}).status_code == 404)

async def ao_mesmo_tempo(chamadas):
    """Segura a trava dos admins até os pedidos estarem todos na fila e solta: força a corrida sempre."""
    con, olho = [await asyncpg.connect(os.environ["DATABASE_URL"]) for _ in range(2)]
    async with httpx.AsyncClient(base_url=c.base_url, timeout=60) as h:
        tr = con.transaction(); await tr.start()
        await con.execute("SELECT id FROM usuarios WHERE role = 'admin' ORDER BY id FOR UPDATE")
        ts = [asyncio.create_task(h.request(m, p, headers=k, json=j)) for m, p, k, j in chamadas]
        for _ in range(100):
            fila = await olho.fetchval("SELECT COUNT(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()")
            if fila >= len(chamadas): break
            await asyncio.sleep(.05)
        await tr.rollback()
        rs = await asyncio.gather(*ts)
    await con.close(); await olho.close()
    return fila, rs

outros = [r["id"] for r in sql("SELECT id FROM usuarios WHERE role = 'admin' AND ativo AND id <> ALL($1::uuid[])", [a, b])]
sql("UPDATE usuarios SET ativo = false WHERE id = ANY($1::uuid[])", outros)      # sobram só A e B
try:
    for nome, corpo in (("desativar", {"ativo": False}), ("rebaixar", {"role": "aluno"})):
        fila, rs = asyncio.run(ao_mesmo_tempo([("PATCH", f"{U}/{b}", HA, corpo), ("PATCH", f"{U}/{a}", HB, corpo)]))
        recusa = [r for r in rs if r.status_code != 200]
        t(f"{nome} o último administrador é recusado (dois pedidos juntos)", fila == 2 and len(recusa) == 1 and recusa[0].status_code == 400
          and "único administrador" in recusa[0].text, [(fila, r.status_code, r.text) for r in rs])
        t(f"sobra 1 administrador ativo depois de {nome}", sql("SELECT COUNT(*) AS n FROM usuarios WHERE role = 'admin' AND ativo")[0]["n"] == 1)
        sql("UPDATE usuarios SET ativo = true, role = 'admin' WHERE id = ANY($1::uuid[])", [a, b])
finally:
    sql("UPDATE usuarios SET ativo = true WHERE id = ANY($1::uuid[])", outros)
fila, rs = asyncio.run(ao_mesmo_tempo([("PATCH", f"{U}/{b}", HA, {"ativo": False}), ("PATCH", f"{U}/{a}", HB, {"ativo": False})]))
t("admin recém-desativado não conclui ação que já estava na fila", sorted(r.status_code for r in rs) == [200, 403], [r.text for r in rs])
sql("UPDATE usuarios SET ativo = true WHERE id = ANY($1::uuid[])", [a, b])
t("com outro admin ativo, desativar e reativar funcionam", c.patch(f"{U}/{b}", headers=HA, json={"ativo": False}).status_code == 200
  and login(eb).status_code == 403 and c.patch(f"{U}/{b}", headers=HA, json={"ativo": True}).status_code == 200 and login(eb).status_code == 200)

print("2) Aluno não acessa Admin nem Pacientes pelo servidor")
# as rotas vêm do próprio servidor: rota nova entra no teste sozinha
livres = {"/api/admin/meu-banco"}
rotas = [(m.upper(), p) for p, ms in c.get("/openapi.json").json()["paths"].items() for m in ms if p.startswith(("/api/admin", "/api/pacientes")) and p not in livres]
for quem, h, cod in (("aluno", AL, 403), ("sem login", {}, 401)):
    furos = [(m, p, s) for m, p in rotas if (s := c.request(m, re.sub(r"\{[^}]+\}", str(uuid.uuid4()), p), headers=h,
             json={} if m in ("POST", "PATCH") else None).status_code) != cod]
    # corpo incompleto é barrado antes do perfil só se a rota responder 422: também não entrega nada, mas conta como furo
    t(f"{quem}: {len(rotas)} rotas de Admin e Pacientes respondem {cod}", len(rotas) >= 20 and not furos, furos)

me, _, ME = criar("mentor")
turma = c.post("/api/turmas/", headers=ME, json={"nome": "Turma TESTE"}).json()
c.post("/api/turmas/entrar", headers=AL, json={"codigo": turma["codigo"]})
t("mentor vê os membros da turma", c.get(f"/api/turmas/{turma['id']}", headers=ME).status_code == 200)
t("aluno não vê membros nem e-mails", c.get(f"/api/turmas/{turma['id']}", headers=AL).status_code == 403 and "@" not in c.get("/api/turmas/", headers=AL).text)
t("aluno não lista alunos", c.get("/api/historico/alunos", headers=AL).status_code == 403)
c.patch(f"{U}/{me}", headers=M, json={"role": "aluno"})
t("mentor que virou aluno perde os e-mails da turma", c.get(f"/api/turmas/{turma['id']}", headers=ME).status_code == 403)

print("3) Meus dados")
for role in ("admin", "professor", "mentor", "aluno"):
    i, e, h = criar(role)
    t(f"{role} abre os próprios dados", (r := c.get(f"{D}/perfil", headers=h)).status_code == 200 and r.json()["email"] == e and r.json()["biometrias"] == [], r.text)
t("sem login 401", c.get(f"{D}/perfil").status_code == 401)
t("troca o nome", c.patch(f"{D}/perfil", headers=AL, json={"nome": "  Aluna   Nova TESTE "}).json().get("nome") == "Aluna Nova TESTE")
t("nome vazio recusado", c.patch(f"{D}/perfil", headers=AL, json={"nome": "  "}).status_code == 400)
def senha(h, at, nv): return c.post(f"{D}/senha", headers=h, json={"senha_atual": at, "nova_senha": nv})
t("senha atual errada é recusada e nada muda", senha(AL, "Errada99", "Nova1234").status_code == 400 and login(eal).status_code == 200)
t("senha nova curta ou igual é recusada", senha(AL, "Senha123", "123").status_code == 400 and senha(AL, "Senha123", "Senha123").status_code == 400)
t("troca a senha com a atual certa", senha(AL, "Senha123", "Nova1234").status_code == 200 and login(eal).status_code == 401 and login(eal, "Nova1234").status_code == 200)
AL = cab(login(eal, "Nova1234"))      # a troca encerrou a sessão anterior
me = lambda h: c.get("/api/auth/me", headers=h).status_code
so, eo, S1 = criar("aluno"); S2 = cab(login(eo))
t("errar a senha atual não derruba ninguém", senha(S1, "Errada99", "Nova1234").status_code == 400 and (me(S1), me(S2)) == (200, 200))
r = senha(S1, "Senha123", "Nova1234")
t("trocar a senha derruba as outras sessões e mantém quem trocou", (me(S1), me(S2), me(cab(r))) == (401, 401, 200))
t("sessão derrubada não abre nenhum dado", c.get(f"{D}/perfil", headers=S2).status_code == 401 and c.get("/api/historico/me", headers=S2).status_code == 401)
S3 = cab(login(eo, "Nova1234"))
r = c.patch(f"{U}/{so}/senha", headers=M, json={"nova_senha": "Outra1234"})
t("senha trocada pelo Admin derruba a pessoa e não entrega token dela", r.status_code == 200 and "access_token" not in r.json() and me(S3) == 401 and me(M) == 200)
t("trocar nome não derruba a sessão", c.patch(f"{D}/perfil", headers=(h := cab(login(eo, "Outra1234"))), json={"nome": "Outro TESTE"}).status_code == 200 and me(h) == 200)
t("o hash da senha não aparece nas respostas", all("senha" not in c.get(p, headers=h).text and "$2b$" not in c.get(p, headers=h).text for p in ("/api/auth/me", f"{D}/perfil")))
import jwt, time
velho = {"Authorization": "Bearer " + jwt.encode({"sub": so, "exp": int(time.time()) + 600}, os.environ["JWT_SECRET"], algorithm="HS256")} if os.getenv("JWT_SECRET") else None
t("quem já estava logado antes da atualização continua", velho is None or me(velho) == 200)
t("marca de senha forjada ou trocada é recusada", velho is None or me({"Authorization": "Bearer " + jwt.encode({"sub": so, "sv": "x", "exp": int(time.time()) + 600}, os.environ["JWT_SECRET"], algorithm="HS256")}) == 401)
_, ex, X = criar("aluno")
t("8 erros bloqueiam (429), até com a senha certa", [senha(X, "Errada99", "Nova1234").status_code for _ in range(9)] == [400] * 8 + [429] and senha(X, "Senha123", "Nova1234").status_code == 429)

i, e0, H = criar("aluno")
e1, e2 = novo(), novo()
def pedir(e, s="Senha123", h=None): return c.post(f"{D}/email/codigo", headers=h or H, json={"email": e, "senha_atual": s})
def conf(e, k, h=None): return c.post(f"{D}/email/confirmar", headers=h or H, json={"email": e, "codigo": k})
t("e-mail: senha errada, inválido, igual e já usado são recusados", [pedir(e1, "Errada99").status_code, pedir("abc").status_code, pedir(e0).status_code, pedir(eal).status_code] == [400, 400, 400, 409])
t("e-mail do Master não entra nem sai", pedir("admin@teste.com").status_code == 409 and pedir(e1, "Admin123", M).status_code == 403)
t("envia o código ao endereço novo", pedir(e1).status_code == 200 and codigo(e1) and not codigo(e0))
t("pedir de novo em seguida espera", pedir(e1).status_code == 429)
k = codigo(e1); errado = "000000" if k != "000000" else "111111"
t("sem o código certo o e-mail não muda", conf(e1, errado).status_code == 400 and login(e0).status_code == 200)
t("o código não serve para outro endereço", conf(e2, k).status_code == 400)
t("o código não serve para outra conta", conf(e1, k, AL).status_code == 400)
t("com o código, troca", conf(e1, k).status_code == 200 and login(e1).status_code == 200 and login(e0).status_code == 401)
t("o código não vale duas vezes", conf(e1, k).status_code == 400 and conf(e2, k).status_code == 400)
sql("DELETE FROM email_codigos WHERE usuario_id = $1::uuid", i)
pedir(e2); k = codigo(e2); errado = "000000" if k != "000000" else "111111"
t("5 erros queimam o código", all(conf(e2, errado).status_code == 400 for _ in range(5)) and conf(e2, k).status_code == 400 and login(e1).status_code == 200)

for dono, cid in ((i, "cred-" + uuid.uuid4().hex), (al, "cred-" + uuid.uuid4().hex)):
    sql("INSERT INTO webauthn_credentials (usuario_id, credential_id, public_key, device_name) VALUES ($1::uuid, $2, $3, 'iPhone TESTE')", dono, cid, b"x")
minha = c.get(f"{D}/perfil", headers=H).json()["biometrias"]
t("vê só os próprios aparelhos", len(minha) == 1)
t("não desativa aparelho de outra conta", c.delete(f"{D}/biometrias/{minha[0]['id']}", headers=AL).status_code == 404 and len(c.get(f"{D}/perfil", headers=H).json()["biometrias"]) == 1)
t("desativa o próprio", c.delete(f"{D}/biometrias/{minha[0]['id']}", headers=H).status_code == 200 and c.get(f"{D}/perfil", headers=H).json()["biometrias"] == [])
t("Master continua entrando", login("admin@teste.com", "Admin123").status_code == 200)
print(f"{total - len(falhas)} de {total} ok"); sys.exit(bool(falhas))
