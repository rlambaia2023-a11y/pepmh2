"""Painel admin: trocar e-mail, excluir usuário e proteção da conta Master.
Backend em BASE_URL (padrão http://localhost:8077) com MASTER_EMAIL=admin@teste.com e MASTER_SENHA=Admin123.
Use só banco de teste; DATABASE_URL precisa apontar para o mesmo banco do backend."""
import asyncio, os, sys, uuid
import asyncpg, httpx

c = httpx.Client(base_url=os.getenv("BASE_URL", "http://localhost:8077"), timeout=60)
falhas = []
def t(nome, cond, extra=""):
    print("  ✔" if cond else "  ✘", nome, "" if cond else str(extra)[:300])
    if not cond: falhas.append(nome)
def login(e, s="Senha123"): return c.post("/api/auth/login", json={"email": e, "senha": s})
def cab(r): return {"Authorization": "Bearer " + r.json()["access_token"]}
def novo(): return f"u{uuid.uuid4().hex[:8]}@t.com"
def criar(role, email):
    r = c.post("/api/admin/usuarios", headers=M, json={"nome": f"Teste {role}", "email": email, "senha": "Senha123", "role": role})
    return r.json()["id"]
U = "/api/admin/usuarios"

r = login("admin@teste.com", "Admin123"); M = cab(r); mid = r.json()["id"]
ea, eb, ep, e2 = novo(), novo(), novo(), novo()
a, b, p, adm2 = criar("aluno", ea), criar("aluno", eb), criar("professor", ep), criar("admin", e2)
A2, HA, HP = cab(login(e2)), cab(login(ea)), cab(login(ep))

lista = {u["id"]: u for u in c.get(U, headers=M).json()}
t("só o Master vem marcado", [i for i, u in lista.items() if u["master"]] == [mid])

# e-mail
certo = novo()
t("e-mail inválido 400", all(c.patch(f"{U}/{a}/email", headers=M, json={"email": x}).status_code == 400 for x in ("", "abc", "a@b", "a b@c.com", "@c.com", "a@b@c.com")))
t("e-mail repetido 409", c.patch(f"{U}/{a}/email", headers=M, json={"email": eb.upper()}).status_code == 409)
r = c.patch(f"{U}/{a}/email", headers=M, json={"email": f"  {certo.upper()} "}); t("troca e-mail", r.status_code == 200, r.text)
t("entra com o e-mail novo", login(certo).status_code == 200)
t("não entra com o antigo", login(ea).status_code == 401)
t("e-mail de inexistente 404", c.patch(f"{U}/{uuid.uuid4()}/email", headers=M, json={"email": novo()}).status_code == 404)
t("aluno não troca e-mail 403", c.patch(f"{U}/{b}/email", headers=HA, json={"email": novo()}).status_code == 403)
errado, corrigido = novo(), novo()
c.post("/api/auth/register", json={"nome": "Pendente", "email": errado, "senha": "Senha123", "role": "aluno"})
pend = next(u for u in c.get(U, headers=M).json() if u["email"] == errado)
r = c.patch(f"{U}/{pend['id']}/email", headers=M, json={"email": corrigido})
u = next(u for u in c.get(U, headers=M).json() if u["id"] == pend["id"])
t("cadastro pendente corrigido segue pendente", r.status_code == 200 and u["email"] == corrigido and u["cadastro_status"] == "pendente" and not u["email_confirmado"], r.text)

# Master protegido de outro admin
for nome, r in {
    "excluir": c.delete(f"{U}/{mid}", headers=A2), "desativar": c.patch(f"{U}/{mid}", headers=A2, json={"ativo": False}),
    "rebaixar": c.patch(f"{U}/{mid}", headers=A2, json={"role": "aluno"}), "rejeitar": c.post(f"{U}/{mid}/rejeitar", headers=A2),
    "trocar senha": c.patch(f"{U}/{mid}/senha", headers=A2, json={"nova_senha": "Outra123"}),
    "trocar e-mail": c.patch(f"{U}/{mid}/email", headers=A2, json={"email": novo()}),
}.items(): t(f"outro admin não consegue {nome} o Master", r.status_code == 403, r.text)
t("Master não se exclui", c.delete(f"{U}/{mid}", headers=M).status_code in (400, 403))
r = c.patch(f"{U}/{mid}/senha", headers=M, json={"nova_senha": "Admin123"})
t("Master troca a própria senha e segue logado com o token novo", r.status_code == 200 and c.get("/api/auth/me", headers=M).status_code == 401
  and c.get("/api/auth/me", headers=(M := cab(r))).status_code == 200, r.text)
t("admin comum não se exclui", c.delete(f"{U}/{adm2}", headers=A2).status_code == 400)

# exclusão
async def sql(q, *args):
    con = await asyncpg.connect(os.environ["DATABASE_URL"])
    try: return await con.fetch(q, *args)
    finally: await con.close()
asyncio.run(sql("INSERT INTO mentoria_assuntos (titulo, criado_por) VALUES ($1, $2::uuid)", f"Assunto {p}", p))
soltas = asyncio.run(sql("""SELECT conrelid::regclass::text AS tabela FROM pg_constraint
    WHERE contype = 'f' AND confrelid = 'usuarios'::regclass AND confdeltype NOT IN ('c', 'n')"""))
t("nenhuma tabela nova trava a exclusão", {r["tabela"] for r in soltas} <= {"mentoria_assuntos"}, soltas)
t("aluno não exclui 403", c.delete(f"{U}/{b}", headers=HA).status_code == 403)
t("sem login 401", c.delete(f"{U}/{b}").status_code == 401)
r = c.delete(f"{U}/{p}", headers=M); t("exclui professor autor de assunto", r.status_code == 200, r.text)
r = c.delete(f"{U}/{a}", headers=A2); t("admin comum exclui aluno", r.status_code == 200, r.text)
t("assunto do professor continua, sem autor", [r["criado_por"] for r in asyncio.run(sql("SELECT criado_por FROM mentoria_assuntos WHERE titulo = $1", f"Assunto {p}"))] == [None])
t("excluído some da lista", not {a, p} & {u["id"] for u in c.get(U, headers=M).json()})
t("excluído não entra e o token cai", login(certo).status_code == 401 and c.get("/api/auth/me", headers=HA).status_code == 401)
t("excluir de novo 404", c.delete(f"{U}/{a}", headers=M).status_code == 404)
t("e-mail do excluído fica livre", c.delete(f"{U}/{criar('aluno', certo)}", headers=M).status_code == 200)
t("Master exclui pendente e outro admin", all(c.delete(f"{U}/{i}", headers=M).status_code == 200 for i in (pend["id"], adm2, b)))
t("Master continua entrando", login("admin@teste.com", "Admin123").status_code == 200)
print(f"{len(falhas)} falha(s)"); sys.exit(bool(falhas))
