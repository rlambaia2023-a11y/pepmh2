# Simulado com quantidade escolhida (10/20/30/40/60/90/120) e exclusão de simulados por master/professor/mentor.
# Rodar com o backend em http://localhost:8077 (tests/run_fake_email.py), banco vazio,
# MASTER_EMAIL=admin@teste.com MASTER_SENHA=Admin123.
import httpx, subprocess, sys, time
B = "http://localhost:8077"; c = httpx.Client(base_url=B, timeout=60)
ok = fail = 0
def check(nome, cond, extra=""):
    global ok, fail
    if cond: ok += 1; print("  ✔", nome)
    else: fail += 1; print("  ✘", nome, str(extra)[:300])
def sql(q): return subprocess.check_output(["psql", "-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "tego", "-Atc", q], text=True).strip()
def login(e, s):
    r = c.post("/api/auth/login", json={"email": e, "senha": s}); r.raise_for_status()
    return {"Authorization": "Bearer " + r.json()["access_token"]}

adm = login("admin@teste.com", "Admin123")
for nome, email, role in [("Aluna Ana", "ana@q.com", "aluno"), ("Aluno Beto", "beto@q.com", "aluno"),
                          ("Profa Mila", "mila@q.com", "professor"), ("Prof Outro", "outro@q.com", "professor")]:
    c.post("/api/admin/usuarios", headers=adm, json={"nome": nome, "email": email, "senha": "Senha123", "role": role})
ana, beto, mila, outro = [login(e, "Senha123") for e in ["ana@q.com", "beto@q.com", "mila@q.com", "outro@q.com"]]
t = c.post("/api/turmas/", headers=mila, json={"nome": "Turma da Mila"}).json()
c.post("/api/turmas/entrar", headers=ana, json={"codigo": t["codigo"]})

sql("""insert into tego_questoes (area_id,topico,dificuldade,enunciado,alternativa_a,alternativa_b,alternativa_c,alternativa_d,gabarito,explicacao)
select a,'tema '||a,'medio','Enunciado da área '||a||' número '||g,'a','b','c','d','B','Explicação' from generate_series(1,12) a, generate_series(1,40) g""")

def preparar(h, corpo):
    r = c.post("/api/tego/simulado-completo/iniciar", headers=h, json=corpo)
    if r.status_code != 200: return r
    s = r.json()
    for _ in range(40):
        s = c.get(f"/api/tego/simulado-completo/{s['id']}", headers=h).json()
        if s["status"] != "preparando": break
        time.sleep(0.3)
    return s

print("A) Quantidade escolhida")
check("quantidade fora da lista = 400", c.post("/api/tego/simulado-completo/iniciar", headers=ana, json={"quantidade": 50}).status_code == 400)
for q in (20, 30, 40, 60, 90, 120):
    s = preparar(beto, {"quantidade": q})
    b = s.get("blocos", {})
    check(f"{q} questões: {q//2} Gineco + {q//2} Obstetrícia, {q} min por bloco",
          s["status"] == "pronto" and s["total_questoes"] == q and b.get("1", {}).get("total") == q // 2
          and b.get("2", {}).get("total") == q // 2 and s["minutos_por_bloco"] == q, (s["status"], s.get("total_questoes"), b, s.get("minutos_por_bloco"), s.get("preparo")))
    c.post(f"/api/tego/simulado-completo/{s['id']}/abandonar", headers=beto)
s = preparar(ana, {})
check("sem escolher continua 120", s["total_questoes"] == 120 and s["minutos_por_bloco"] == 120, s.get("total_questoes"))
c.post(f"/api/tego/simulado-completo/{s['id']}/abandonar", headers=ana)
s = preparar(ana, {"quantidade": 10, "minutos_por_bloco": 15})
check("10 questões com tempo escolhido (15 min)", s["status"] == "pronto" and s["por_bloco"] == 5 and s["minutos_por_bloco"] == 15, s)
areas_g = sql(f"select count(distinct area_id) from tego_simulado_itens where simulado_id='{s['id']}' and bloco=1")
check("bloco de Gineco só com áreas de Gineco", sql(f"select count(*) from tego_simulado_itens where simulado_id='{s['id']}' and bloco=1 and area_id in (1,2,12)") == "0", areas_g)
c.post(f"/api/tego/simulado-completo/{s['id']}/comecar-bloco", headers=ana)
for o in range(1, 6): c.post(f"/api/tego/simulado-completo/{s['id']}/responder", headers=ana, json={"ordem": o, "resposta": "B"})
c.post(f"/api/tego/simulado-completo/{s['id']}/encerrar-bloco", headers=ana)
c.post(f"/api/tego/simulado-completo/{s['id']}/comecar-bloco", headers=ana)
for o in range(6, 9): c.post(f"/api/tego/simulado-completo/{s['id']}/responder", headers=ana, json={"ordem": o, "resposta": "B"})
fim = c.post(f"/api/tego/simulado-completo/{s['id']}/encerrar-bloco", headers=ana).json()
res = c.get(f"/api/tego/simulado-completo/{s['id']}/resultado", headers=ana).json()
check("resultado do de 10: Gineco 100%, Obstetrícia 60%, 8/10", res.get("ginecologia") == 100 and res.get("obstetricia") == 60 and res.get("acertos") == 8 and res.get("total") == 10, res)
h = c.get("/api/historico/me", headers=ana).json()
check("aparece no histórico com 10 questões", h["simulados"] and h["simulados"][0]["total_questoes"] == 10, h["simulados"][:1])
banco_antes = sql("select tego_sessoes||'|'||tego_acertos||'|'||tego_total from banco_aluno u join usuarios x on x.id=u.usuario_id where x.email='ana@q.com'")

print("B) Apagar simulado")
sid = s["id"]
check("aluno não apaga (nem o próprio)", c.delete(f"/api/historico/simulados/{sid}", headers=ana).status_code == 403)
check("professor de outra turma não apaga", c.delete(f"/api/historico/simulados/{sid}", headers=outro).status_code == 403)
check("id inexistente = 404", c.delete("/api/historico/simulados/00000000-0000-0000-0000-000000000000", headers=mila).status_code == 404)
check("id inválido = 404", c.delete("/api/historico/simulados/abc", headers=mila).status_code == 404)
r = c.delete(f"/api/historico/simulados/{sid}", headers=mila)
check("professora da turma apaga o simulado da aluna", r.status_code == 200, r.text)
check("sumiu do banco (simulado, itens e respostas)",
      sql(f"select (select count(*) from tego_simulados_v2 where id='{sid}')+(select count(*) from tego_simulado_itens where simulado_id='{sid}')+(select count(*) from tego_respostas_v2 where simulado_id='{sid}')") == "0")
check("saiu da linha do tempo", sql(f"select count(*) from atividades_usuario where detalhe->>'simulado_id'='{sid}'") == "0")
banco_depois = sql("select tego_sessoes||'|'||tego_acertos||'|'||tego_total from banco_aluno u join usuarios x on x.id=u.usuario_id where x.email='ana@q.com'")
check("totais do aluno desfeitos", banco_antes == "1|8|10" and banco_depois == "0|0|0", (banco_antes, banco_depois))
check("histórico do aluno sem o simulado", c.get("/api/historico/me", headers=ana).json()["simulados"] == [])
# professora apaga o próprio; master apaga o de qualquer um
sm = preparar(mila, {"quantidade": 20})
check("professora apaga o próprio (em preparo/pronto)", c.delete(f"/api/historico/simulados/{sm['id']}", headers=mila).status_code == 200)
sb = preparar(beto, {"quantidade": 20})
check("professora não apaga de aluno fora da turma", c.delete(f"/api/historico/simulados/{sb['id']}", headers=mila).status_code == 403)
check("master apaga o de qualquer aluno", c.delete(f"/api/historico/simulados/{sb['id']}", headers=adm).status_code == 200)
check("depois de apagado, aluno começa outro normalmente", preparar(beto, {"quantidade": 30})["status"] == "pronto")

print("C) Painel do master: histórico e simulados de qualquer usuário")
beto_id = sql("select id from usuarios where email='beto@q.com'")
check("aluno não abre o histórico pelo painel", c.get(f"/api/admin/usuarios/{beto_id}/historico", headers=ana).status_code == 403)
check("professora não zera histórico (só master)", c.delete(f"/api/admin/usuarios/{beto_id}/historico", headers=mila).status_code == 403)
hb = c.get(f"/api/admin/usuarios/{beto_id}/historico", headers=adm).json()
check("master vê todos os simulados do aluno (qualquer status)", len(hb["simulados"]) >= 7 and hb["totais"]["simulados"] == len(hb["simulados"]), hb.get("totais"))
c.post("/api/tego/simulado/resultado", headers=beto, json={"respostas": [{"area_id": 1, "correta": True}, {"area_id": 2, "correta": False}]})
sql(f"insert into atividades_usuario (usuario_id,tipo,titulo) values ('{beto_id}','sala_entrada','sala x')")
um = hb["simulados"][0]["id"]
check("master apaga um simulado pelo painel", c.delete(f"/api/historico/simulados/{um}", headers=adm).status_code == 200)
z = c.delete(f"/api/admin/usuarios/{beto_id}/historico", headers=adm)
check("master zera o histórico", z.status_code == 200 and z.json()["simulados"] >= 1, z.text)
hb2 = c.get(f"/api/admin/usuarios/{beto_id}/historico", headers=adm).json()
check("depois de zerar: sem simulados, questões nem linha do tempo", hb2["totais"] == {"questoes": 0, "acertos": 0, "simulados": 0, "atividades": 0}, hb2["totais"])
check("presença em sala de mentoria preservada", sql(f"select count(*) from atividades_usuario where usuario_id='{beto_id}' and tipo='sala_entrada'") == "1")
check("conta e turma continuam", c.get("/api/historico/me", headers=beto).status_code == 200)
check("usuário inexistente = 404", c.get("/api/admin/usuarios/00000000-0000-0000-0000-000000000000/historico", headers=adm).status_code == 404)

print(f"\n{ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
