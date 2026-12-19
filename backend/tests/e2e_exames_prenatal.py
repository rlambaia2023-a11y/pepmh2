# Exames do pré-natal: registro, ordem, edição, exclusão e permissão. Só dados fictícios.
# Backend em BASE_URL (padrão http://localhost:8077), banco de teste, MASTER_EMAIL=admin@teste.com e MASTER_SENHA=Admin123.
import os, sys, uuid
from datetime import datetime, timedelta, timezone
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
for n, r in [("ex1", "professor"), ("ex2", "professor"), ("exaluno", "aluno"), ("exmentor", "mentor")]:
    c.post("/api/admin/usuarios", headers=adm, json={"nome": f"{n} TESTE", "email": f"{n}@teste.com", "senha": "Senha123", "role": r})
A, B, AL, ME = (login(f"{n}@teste.com") for n in ("ex1", "ex2", "exaluno", "exmentor"))
pid = c.post("/api/pacientes/criar", headers=A, json={"nome": "Fictícia Exame TESTE"}).json()["paciente"]["id"]
outra = c.post("/api/pacientes/criar", headers=A, json={"nome": "Fictícia Outra TESTE"}).json()["paciente"]["id"]
BASE = {"paciente_id": pid, "tipo": "laboratorial", "nome": "Hemograma", "data_exame": "2026-12-05", "resultado": "Hb 11,8 (TESTE)", "observacoes": "jejum"}


def novo(h=A, **k): return c.post("/api/prenatal/exames", headers=h, json={**BASE, **k})
def lista(h=A, p=pid): return c.get("/api/prenatal/exames", headers=h, params={"paciente_id": p})


print("1) Registrar e listar")
r = novo(); ex = r.json().get("exame", {}); eid = ex.get("id")
check("grava todos os campos", r.status_code == 200 and all(ex[k] == BASE[k] for k in BASE), r.text)
check("05/12/2026 volta como 5 de dezembro", ex.get("data_exame") == "2026-12-05")
novo(nome="Morfológico", tipo="ultrassom", data_exame="2026-11-30"); novo(nome="Antigo", tipo="outro", data_exame="2025-12-31", resultado=None)
check("ordem cronológica na virada de mês e de ano", [x["nome"] for x in lista().json()["exames"]] == ["Antigo", "Morfológico", "Hemograma"], lista().text)
check("outra paciente não mistura", lista(p=outra).json()["exames"] == [])
amanha = (datetime.now(timezone(timedelta(hours=-3))).date() + timedelta(days=1)).isoformat()
for n, k, cod in [("tipo inválido", {"tipo": "raio"}, 422), ("sem tipo", {"tipo": None}, 400), ("sem nome", {"nome": " "}, 400), ("sem data", {"data_exame": None}, 400),
                  ("data que não existe", {"data_exame": "2026-02-31"}, 400), ("data em dd/mm/aaaa crua", {"data_exame": "05/12/2026"}, 400),
                  ("data no futuro", {"data_exame": amanha}, 400), ("paciente vazia", {"paciente_id": ""}, 400), ("paciente inexistente", {"paciente_id": str(uuid.uuid4())}, 404)]:
    r = novo(**k); check(f"{n} = {cod}", r.status_code == cod, r.text)

print("2) Editar e excluir")
r = c.patch(f"/api/prenatal/exames/{eid}", headers=A, json={"data_exame": "2026-11-01", "observacoes": ""}).json()["exame"]
check("edita só o enviado; vazio limpa", (r["data_exame"], r["observacoes"], r["resultado"]) == ("2026-11-01", None, BASE["resultado"]), r)
check("não aceita apagar o nome", c.patch(f"/api/prenatal/exames/{eid}", headers=A, json={"nome": ""}).status_code == 400)
c.patch(f"/api/prenatal/exames/{eid}", headers=A, json={"paciente_id": outra, "nome": "Hemograma"})
check("edição não muda o exame de paciente", lista(p=outra).json()["exames"] == [])

print("3) Permissão no servidor")
for quem, h, cod in (("aluno", AL, 403), ("mentor", ME, 403), ("sem login", {}, 401)):
    rs = [lista(h), novo(h), c.patch(f"/api/prenatal/exames/{eid}", headers=h, json={"nome": "Invadido"}), c.delete(f"/api/prenatal/exames/{eid}", headers=h)]
    check(f"{quem}: ver, criar, editar e excluir = {cod}", all(x.status_code == cod for x in rs), [x.status_code for x in rs])
rs = [lista(B), novo(B), c.patch(f"/api/prenatal/exames/{eid}", headers=B, json={"nome": "Invadido"}), c.delete(f"/api/prenatal/exames/{eid}", headers=B)]
check("outra profissional: tudo 404", all(x.status_code == 404 for x in rs), [x.status_code for x in rs])
check("nada foi alterado", "Hemograma" in [x["nome"] for x in lista().json()["exames"]] and len(lista().json()["exames"]) == 3)
check("a dona exclui", c.delete(f"/api/prenatal/exames/{eid}", headers=A).status_code == 200 and len(lista().json()["exames"]) == 2)
check("excluir de novo = 404", c.delete(f"/api/prenatal/exames/{eid}", headers=A).status_code == 404)

print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
