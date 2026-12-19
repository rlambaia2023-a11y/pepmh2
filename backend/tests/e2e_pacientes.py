# Cadastro de paciente e bloqueio clínico por perfil. Só dados fictícios.
# Backend em BASE_URL (padrão http://localhost:8077), banco vazio, MASTER_EMAIL=admin@teste.com e MASTER_SENHA=Admin123.
import os, re, sys, uuid
import httpx

c = httpx.Client(base_url=os.getenv("BASE_URL", "http://localhost:8077"), timeout=60)
ok = fail = 0


def check(n, cond, extra=""):
    global ok, fail
    if cond: ok += 1; print("  ✔", n)
    else: fail += 1; print("  ✘", n, str(extra)[:300])


def login(e, s="Senha123"):
    return {"Authorization": "Bearer " + c.post("/api/auth/login", json={"email": e, "senha": s}).json()["access_token"]}


adm = login("admin@teste.com", "Admin123")
for n, e, r in [("Prof Um TESTE", "um@teste.com", "professor"), ("Prof Dois TESTE", "dois@teste.com", "professor"),
                ("Aluno TESTE", "aluno@teste.com", "aluno"), ("Mentor TESTE", "mentor@teste.com", "mentor")]:
    c.post("/api/admin/usuarios", headers=adm, json={"nome": n, "email": e, "senha": "Senha123", "role": r})
A, B, AL, ME = (login(e) for e in ("um@teste.com", "dois@teste.com", "aluno@teste.com", "mentor@teste.com"))

print("1) Toda rota clínica do servidor barra aluno, mentor e quem não tem login")
# As rotas vêm do próprio servidor: rota clínica nova entra neste teste sozinha.
CLINICAS = ("/api/pacientes", "/api/prontuario", "/api/prenatal", "/api/agenda", "/api/teleconsulta", "/api/ia/")
ABERTAS = {"/api/teleconsulta/espera/entrar", "/api/teleconsulta/sala-info/{link_token}", "/api/teleconsulta/provider",  # sala da paciente
           "/api/ia/painel"}                                                                                           # Início, sem número clínico
rotas = [(m.upper(), p) for p, ms in c.get("/openapi.json").json()["paths"].items()
         if p.startswith(CLINICAS) and p not in ABERTAS for m in ms]
check("encontrou as rotas clínicas", len(rotas) >= 30 and all(any(p.startswith(x) for _, p in rotas) for x in CLINICAS), len(rotas))
for quem, h, esperado in (("aluno", AL, 403), ("mentor", ME, 403), ("sem login", {}, 401)):
    furos = []
    for m, p in rotas:
        r = c.request(m, re.sub(r"\{[^}]+\}", str(uuid.uuid4()), p), headers=h, json={} if m in ("POST", "PATCH", "PUT") else None)
        if r.status_code != esperado: furos.append((m, p, r.status_code))
    check(f"{quem}: {len(rotas)} rotas respondem {esperado}", not furos, furos)
furos = [(m, p) for m, p in rotas if c.request(m, re.sub(r"\{[^}]+\}", str(uuid.uuid4()), p), headers=A,
         json={} if m in ("POST", "PATCH", "PUT") else None).status_code in (401, 403)]
check("profissional não é barrado em nenhuma", not furos, furos)

print("2) Início")
check("aluno abre o painel sem número clínico", (r := c.get("/api/ia/painel", headers=AL)).status_code == 200 and r.json()["prenatal_ativos"] is None, r.text)
check("mentor abre o painel sem número clínico", c.get("/api/ia/painel", headers=ME).json()["prenatal_ativos"] is None)
check("profissional recebe o número", c.get("/api/ia/painel", headers=A).json()["prenatal_ativos"] == 0)
check("painel não cita Claude", "Claude" not in c.get("/api/ia/painel", headers=A).text)
check("aluno continua com o relato clínico", c.get("/api/relatos/", headers=AL).status_code == 200)

print("3) Cadastro")
r = c.post("/api/pacientes/criar", headers=A, json={
    "nome": "  Paciente   Fictícia Um ", "data_nascimento": "1996-03-15", "cpf": "529.982.247-25", "telefone": "(71) 90000-0001",
    "gestacoes": 2, "partos": 1, "abortos": 0, "cesareas": 1, "alergias": "Dipirona (TESTE)"})
p1 = r.json().get("paciente", {}); pid = p1.get("id")
check("cria e limpa os dados", r.status_code == 200 and p1["nome"] == "Paciente Fictícia Um" and p1["cpf"] == "52998224725", r.text)
check("nascimento volta igual, sem perder um dia", p1.get("data_nascimento") == "1996-03-15" and p1.get("idade") in (30, 31, 32, 33, 34), p1)
for n, b, cod in [("sem nome", {}, 400), ("nome em branco", {"nome": "  "}, 400), ("CPF errado", {"nome": "Teste X", "cpf": "111.111.111-11"}, 400),
                  ("CPF com dígito errado", {"nome": "Teste X", "cpf": "52998224724"}, 400), ("data que não existe", {"nome": "Teste X", "data_nascimento": "2000-02-31"}, 400),
                  ("nascimento no futuro", {"nome": "Teste X", "data_nascimento": "2999-01-01"}, 400), ("e-mail errado", {"nome": "Teste X", "email": "abc"}, 400),
                  ("gestações negativas", {"nome": "Teste X", "gestacoes": -1}, 422), ("CPF repetido", {"nome": "Teste X", "cpf": "52998224725"}, 409)]:
    r = c.post("/api/pacientes/criar", headers=A, json=b); check(f"{n} = {cod}", r.status_code == cod, r.text)
check("campo estranho (dono) é ignorado", c.post("/api/pacientes/criar", headers=A, json={"nome": "Fictícia Dois", "usuario_id": str(uuid.uuid4())}).status_code == 200
      and len(c.get("/api/pacientes/lista", headers=A).json()["pacientes"]) == 2)
check("outro profissional pode cadastrar o mesmo CPF", c.post("/api/pacientes/criar", headers=B, json={"nome": "Fictícia do Dois", "cpf": "52998224725"}).status_code == 200)


def busca(h, q): return [x["nome"] for x in c.get("/api/pacientes/lista", headers=h, params={"busca": q}).json()["pacientes"]]


check("busca por nome", busca(A, "fictícia um") == ["Paciente Fictícia Um"], busca(A, "fictícia um"))
check("busca por CPF com pontos", busca(A, "529.982") == ["Paciente Fictícia Um"])
check("busca por telefone", busca(A, "900000001") == ["Paciente Fictícia Um"])
check("% não vira curinga", busca(A, "%") == [])

print("4) Um profissional não alcança a paciente do outro")
check("lista só as próprias", busca(B, "") == ["Fictícia do Dois"], busca(B, ""))
check("não abre a ficha", c.get(f"/api/pacientes/{pid}", headers=B).status_code == 404)
check("não altera", c.patch(f"/api/pacientes/{pid}", headers=B, json={"nome": "Invadida"}).status_code == 404)
check("administrador também não vê ficha alheia", c.get(f"/api/pacientes/{pid}", headers=adm).status_code == 404)
DT = "2027-03-10T12:00:00.000Z"
ATOS = [("prontuário", "/api/prontuario/criar", {"texto_livre": "Relato fictício TESTE"}),
        ("agenda", "/api/agenda/consulta", {"tipo": "pre_natal", "data_hora": DT, "paciente": "Outro nome"}),
        ("pré-natal", "/api/prenatal/consulta", {"texto_livre": "Consulta fictícia TESTE", "ig_semanas": 20}),
        ("teleconsulta", "/api/teleconsulta/criar", {"nome_pac": "Outro nome", "agendada_para": DT}),
        ("atendimento", "/api/teleconsulta/atendimento", {"paciente_nome": "Outro nome", "data_hora": DT})]
for n, rota, corpo in ATOS:
    r = c.post(rota, headers=B, json={**corpo, "paciente_id": pid}); check(f"{n} com paciente de outro = 404", r.status_code == 404, r.text)
check("id malformado = 400", c.post("/api/prontuario/criar", headers=A, json={"texto_livre": "x", "paciente_id": "abc"}).status_code == 400)

print("5) Vínculo com os módulos")
for n, rota, corpo in ATOS:
    r = c.post(rota, headers=A, json={**corpo, "paciente_id": pid}); check(f"{n} aceita a ficha", r.status_code == 200, r.text)
check("pré-natal avisa que gravou", c.post("/api/prenatal/consulta", headers=A, json={"texto_livre": "x", "ig_semanas": 21, "paciente_nome": "Sem Ficha"}).json().get("gravada") is True)
f = c.get(f"/api/pacientes/{pid}", headers=A).json()
check("ficha mostra os 5 atendimentos", sorted(h["origem"] for h in f["historico"]) == ["agenda", "pre_natal", "prontuario", "teleconsulta", "teleconsulta"], f["historico"])
ag = c.get("/api/agenda/minha-agenda", headers=A).json()["consultas"][0]
check("o nome gravado é o do cadastro, não o digitado", ag["paciente"] == "Paciente Fictícia Um" and ag["paciente_id"] == pid, ag)
r = c.patch(f"/api/agenda/consulta/{ag['id']}", headers=A, json={"status": "confirmada"}).json()["consulta"]
check("mudar só o status mantém o vínculo", r["paciente_id"] == pid, r)
check("não troca para paciente de outro", c.patch(f"/api/agenda/consulta/{ag['id']}", headers=A, json={
    "paciente_id": c.get("/api/pacientes/lista", headers=B).json()["pacientes"][0]["id"]}).status_code == 404)
r = c.patch(f"/api/agenda/consulta/{ag['id']}", headers=A, json={"paciente": "Nome Solto", "paciente_id": None}).json()["consulta"]
check("trocar por nome sem ficha desfaz o vínculo", r["paciente"] == "Nome Solto" and r["paciente_id"] is None, r)
check("sem ficha continua funcionando", c.post("/api/prontuario/criar", headers=A, json={"texto_livre": "x", "paciente_nome": "Sem Ficha"}).status_code == 200)

print("6) Edição e arquivo")
r = c.patch(f"/api/pacientes/{pid}", headers=A, json={"telefone": "", "alergias": "Nenhuma"}).json()["paciente"]
check("edita só o que foi enviado; vazio limpa", r["telefone"] is None and r["alergias"] == "Nenhuma" and r["cpf"] == "52998224725", r)
check("não deixa apagar o nome", c.patch(f"/api/pacientes/{pid}", headers=A, json={"nome": None}).status_code == 400)
c.patch(f"/api/pacientes/{pid}", headers=A, json={"ativo": False})
check("arquivada some da busca", "Paciente Fictícia Um" not in busca(A, ""))
check("e aparece nas arquivadas", [x["id"] for x in c.get("/api/pacientes/lista?arquivadas=true", headers=A).json()["pacientes"]] == [pid])
check("ficha não tem exclusão", c.delete(f"/api/pacientes/{pid}", headers=A).status_code == 405)

print("7) Mudança de perfil vale na hora")
uid = next(u["id"] for u in (lambda j: j if isinstance(j, list) else j.get("usuarios", []))(c.get("/api/admin/usuarios", headers=adm).json()) if u["email"] == "dois@teste.com")
r = c.patch(f"/api/admin/usuarios/{uid}", headers=adm, json={"role": "aluno"})
check("profissional rebaixado a aluno perde acesso com o mesmo login", r.status_code == 200 and c.get("/api/pacientes/lista", headers=B).status_code == 403, r.text)

print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
