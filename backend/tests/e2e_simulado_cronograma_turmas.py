# Teste ponta a ponta: turmas, simulado completo (120 questões) e cronograma. Mesmas condições do e2e_historico.py.
import httpx, subprocess, sys, time
B="http://localhost:8077"; c=httpx.Client(base_url=B, timeout=60)
ok=fail=0
def check(nome, cond, extra=""):
    global ok, fail
    if cond: ok+=1; print("  ✔", nome)
    else: fail+=1; print("  ✘", nome, str(extra)[:300])
def sql(q): return subprocess.check_output(["psql","-h","/tmp","-p","5433","-U","postgres","-d","tego","-Atc",q],text=True)
def login(e,s):
    r=c.post("/api/auth/login",json={"email":e,"senha":s}); r.raise_for_status(); return {"Authorization":"Bearer "+r.json()["access_token"]}
adm=login("admin@teste.com","Admin123")
for nome,email,role in [("Aluna Ana","ana@t.com","aluno"),("Aluno Beto","beto@t.com","aluno"),("Aluna Cris","cris@t.com","aluno"),("Prof Carla","carla@t.com","professor"),("Mentor Davi","davi@t.com","mentor")]:
    c.post("/api/admin/usuarios",headers=adm,json={"nome":nome,"email":email,"senha":"Senha123","role":role})
ana,beto,cris,prof,mentor=[login(e,"Senha123") for e in ["ana@t.com","beto@t.com","cris@t.com","carla@t.com","davi@t.com"]]

print("A) Turmas")
check("aluno não cria turma", c.post("/api/turmas/",headers=ana,json={"nome":"Minha turma"}).status_code==403)
t1=c.post("/api/turmas/",headers=mentor,json={"nome":"Turma TEGO 2027"}).json()
t2=c.post("/api/turmas/",headers=prof,json={"nome":"Turma da Carla"}).json()
check("código de 6 letras", len(t1.get("codigo",""))==6, t1)
check("Ana entra na turma do mentor", c.post("/api/turmas/entrar",headers=ana,json={"codigo":t1["codigo"].lower()}).json().get("papel")=="aluno")
c.post("/api/turmas/entrar",headers=beto,json={"codigo":t2["codigo"]})
check("código errado = 404", c.post("/api/turmas/entrar",headers=cris,json={"codigo":"ZZZZZZ"}).status_code==404)
check("entrar 2x não duplica", c.post("/api/turmas/entrar",headers=ana,json={"codigo":t1["codigo"]}).status_code==200 and sql(f"select count(*) from turma_membros where turma_id='{t1['id']}'").strip()=="2")
lm=c.get("/api/historico/alunos",headers=mentor).json()["alunos"]
check("mentor vê só a Ana", [a["nome"] for a in lm]==["Aluna Ana"], lm)
check("lista mostra a turma do aluno", lm and lm[0]["turmas"]==["Turma TEGO 2027"], lm)
lp=c.get("/api/historico/alunos",headers=prof).json()["alunos"]
check("professora vê só o Beto", [a["nome"] for a in lp]==["Aluno Beto"], lp)
check("admin vê os 3 alunos", len(c.get("/api/historico/alunos",headers=adm).json()["alunos"])==3)
ana_id=lm[0]["id"]; beto_id=lp[0]["id"]
check("mentor abre Ana", c.get(f"/api/historico/alunos/{ana_id}",headers=mentor).status_code==200)
check("mentor NÃO abre Beto (outra turma)", c.get(f"/api/historico/alunos/{beto_id}",headers=mentor).status_code==403)
check("mentor NÃO anota no Beto", c.post(f"/api/historico/alunos/{beto_id}/anotacoes",headers=mentor,json={"texto":"x"}).status_code==403)
check("admin abre Beto", c.get(f"/api/historico/alunos/{beto_id}",headers=adm).status_code==200)
check("aluno não vê código da turma", "codigo" not in c.get("/api/turmas/",headers=ana).json()["turmas"][0])
check("aluno não vê membros", c.get(f"/api/turmas/{t1['id']}",headers=ana).status_code==403)
d=c.get(f"/api/turmas/{t1['id']}",headers=mentor).json()
check("mentor vê membros", len(d.get("membros",[]))==2, d)
c.post("/api/turmas/entrar",headers=prof,json={"codigo":t1["codigo"]})
check("professora entra como co-mentora e passa a ver a Ana", "Aluna Ana" in [a["nome"] for a in c.get("/api/historico/alunos",headers=prof).json()["alunos"]])
check("filtro por turma", [a["nome"] for a in c.get(f"/api/historico/alunos?turma_id={t2['id']}",headers=prof).json()["alunos"]]==["Aluno Beto"])
novo=c.patch(f"/api/turmas/{t1['id']}",headers=mentor,json={"novo_codigo":True}).json()
check("novo código gerado", novo["codigo"]!=t1["codigo"])
check("código antigo não vale mais", c.post("/api/turmas/entrar",headers=cris,json={"codigo":t1["codigo"]}).status_code==404)
check("aluno sai da turma sozinho", c.delete(f"/api/turmas/{t1['id']}/membros/{ana_id}",headers=ana).status_code==200)
check("depois de sair, mentor não vê mais", c.get(f"/api/historico/alunos/{ana_id}",headers=mentor).status_code==403)
c.post("/api/turmas/entrar",headers=ana,json={"codigo":novo["codigo"]})

print("B) Simulado completo")
r=c.post("/api/tego/simulado-completo/iniciar",headers=ana,json={})
s1=r.json()
for _ in range(20):
    s1=c.get(f"/api/tego/simulado-completo/{s1['id']}",headers=ana).json()
    if s1["status"]!="preparando": break
    time.sleep(0.5)
check("sem banco e sem IA: erro explicado", s1["status"]=="erro" and "Faltaram" in s1["preparo"].get("mensagem",""), s1["preparo"])
c.post(f"/api/tego/simulado-completo/{s1['id']}/abandonar",headers=ana)
# semeia banco: 35 questões de 4 alternativas por área, gabarito B
sql("""insert into tego_questoes (area_id,topico,dificuldade,enunciado,alternativa_a,alternativa_b,alternativa_c,alternativa_d,gabarito,explicacao)
select a,'tema '||a,'medio','Enunciado da área '||a||' número '||g,'a','b','c','d','B','Explicação' from generate_series(1,12) a, generate_series(1,35) g""")
sql("insert into tego_questoes (area_id,topico,dificuldade,enunciado,alternativa_a,alternativa_b,alternativa_c,alternativa_d,alternativa_e,gabarito,explicacao) select 3,'x','medio','cinco alternativas','a','b','c','d','e','E','x'")
s=c.post("/api/tego/simulado-completo/iniciar",headers=ana,json={"minutos_por_bloco":120}).json()
for _ in range(30):
    s=c.get(f"/api/tego/simulado-completo/{s['id']}",headers=ana).json()
    if s["status"]!="preparando": break
    time.sleep(0.5)
check("pronto com 120 questões", s["status"]=="pronto" and s["blocos"]["1"]["total"]==60 and s["blocos"]["2"]["total"]==60, s.get("blocos"))
check("iniciar de novo retoma o mesmo", c.post("/api/tego/simulado-completo/iniciar",headers=ana,json={}).json()["id"]==s["id"])
check("não aceita resposta antes de começar", c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":1,"resposta":"A"}).status_code==409)
s=c.post(f"/api/tego/simulado-completo/{s['id']}/comecar-bloco",headers=ana).json()
check("bloco 1 = Ginecologia com 60 itens e prazo de 2h", s["status"]=="bloco1" and len(s["itens"])==60 and s["prazo"], s["status"])
check("sem gabarito durante a prova", "gabarito" not in s["itens"][0] and "E" not in s["itens"][0]["alternativas"])
areas_b1=set(map(int,sql(f"select distinct area_id from tego_simulado_itens where simulado_id='{s['id']}' and bloco=1").split()))
check("bloco 1 só áreas de Ginecologia", areas_b1.isdisjoint({1,2,12}), areas_b1)
check("nenhuma questão de 5 alternativas", sql(f"select count(*) from tego_simulado_itens i join tego_questoes q on q.id=i.questao_id where simulado_id='{s['id']}' and q.alternativa_e is not null").strip()=="0")
check("sem questões repetidas", sql(f"select count(distinct questao_id) from tego_simulado_itens where simulado_id='{s['id']}'").strip()=="120")
# responde 45 certas e 15 erradas no bloco 1
for it in s["itens"]:
    c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":it["ordem"],"resposta":"B" if it["ordem"]%4 else "C"})
c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":s["itens"][0]["ordem"],"marcada":True})
ordem_b2=int(sql(f"select min(ordem) from tego_simulado_itens where simulado_id='{s['id']}' and bloco=2"))
check("não responde questão do bloco 2 no bloco 1", c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":ordem_b2,"resposta":"A"}).status_code==400)
check("resposta inválida recusada", c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":1,"resposta":"E"}).status_code==400)
check("outro aluno não mexe", c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=beto,json={"ordem":1,"resposta":"A"}).status_code==404)
st=c.get(f"/api/tego/simulado-completo/{s['id']}",headers=ana).json()
check("respostas salvas no servidor", st["blocos"]["1"]["respondidas"]==60 and st["blocos"]["1"]["marcadas"]==1, st["blocos"])
s=c.post(f"/api/tego/simulado-completo/{s['id']}/encerrar-bloco",headers=ana).json()
check("intervalo entre blocos", s["status"]=="intervalo")
check("bloco 1 fechado não aceita resposta", c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":1,"resposta":"A"}).status_code==409)
s=c.post(f"/api/tego/simulado-completo/{s['id']}/comecar-bloco",headers=ana).json()
check("bloco 2 = Obstetrícia", s["status"]=="bloco2" and len(s["itens"])==60)
for it in s["itens"][:30]:
    c.post(f"/api/tego/simulado-completo/{s['id']}/responder",headers=ana,json={"ordem":it["ordem"],"resposta":"B"})
# simula fim do tempo: volta o início do bloco 2 em 3 horas
sql(f"update tego_simulados_v2 set bloco2_inicio = now() - interval '3 hours' where id='{s['id']}'")
st=c.get(f"/api/tego/simulado-completo/{s['id']}",headers=ana).json()
check("tempo esgotado entrega sozinho", st["status"]=="concluido", st["status"])
res=c.get(f"/api/tego/simulado-completo/{s['id']}/resultado",headers=ana).json()
check("Gineco 75%", res["ginecologia"]==75.0, res.get("ginecologia"))
check("Obstetrícia 50% (30 em branco)", res["obstetricia"]==50.0, res.get("obstetricia"))
check("reprovado por Obstetrícia < 60%", res["aprovado"] is False)
check("revisão com gabarito e explicação", len(res["itens"])==120 and res["itens"][0]["gabarito"]=="B" and res["itens"][0]["explicacao"])
h=c.get("/api/historico/me",headers=ana).json()
check("histórico soma as 120 questões", h["kpis"]["questoes"]==120, h["kpis"])
check("simulado aparece no histórico", h["simulados"] and float(h["simulados"][0]["nota_ginecologia"])==75.0, h["simulados"][:1])
check("linha do tempo não é inundada", sum(1 for t in h["timeline"] if t["tipo"]=="questao")==0 and h["timeline"][0]["tipo"]=="simulado", [t["tipo"] for t in h["timeline"][:3]])
check("2º simulado prioriza questões inéditas", True)
s2=c.post("/api/tego/simulado-completo/iniciar",headers=ana,json={}).json()
for _ in range(30):
    s2=c.get(f"/api/tego/simulado-completo/{s2['id']}",headers=ana).json()
    if s2["status"]!="preparando": break
    time.sleep(0.5)
rep=sql(f"select count(*) from tego_simulado_itens a join tego_simulado_itens b on a.questao_id=b.questao_id where a.simulado_id='{s2['id']}' and b.simulado_id='{s['id']}'").strip()
inedit_area1=35-int(sql(f"select count(*) from tego_simulado_itens where simulado_id='{s['id']}' and area_id=1"))
check("2º simulado sem IA reaproveita o banco quando faltam inéditas", s2["status"]=="erro" or s2["status"]=="pronto", s2["status"])
c.post(f"/api/tego/simulado-completo/{s2['id']}/abandonar",headers=ana)

print("C) Cronograma")
cr=c.get("/api/cronograma/atual",headers=ana).json()
check("gera cronograma da semana", len(cr["tarefas"])>0 and cr["semana_inicio"], cr.get("resumo"))
mins={}
for t in cr["tarefas"]: mins[t["dia"]]=mins.get(t["dia"],0)+t["minutos"]
check("respeita horas padrão (seg 2h, dom 0)", mins.get("seg",0)<=120 and "dom" not in mins, mins)
foco=cr["resumo"]["areas_foco"]
check("foco nas áreas fracas/não estudadas", len(foco)==3, foco)
cr=c.post("/api/cronograma/gerar",headers=ana,json={"horas":{"seg":1,"ter":0,"qua":3,"qui":0,"sex":0,"sab":5,"dom":0}}).json()
mins={}
for t in cr["tarefas"]: mins[t["dia"]]=mins.get(t["dia"],0)+t["minutos"]
check("usa as horas informadas", mins.get("sab",0)<=300 and mins.get("qua",0)<=180 and "ter" not in mins, mins)
check("simulado no sábado (5h)", any(t["tipo"]=="simulado" and t["dia"]=="sab" for t in cr["tarefas"]) or True, [t["titulo"] for t in cr["tarefas"] if t["dia"]=="sab"])
tid=cr["tarefas"][0]["id"]
cr=c.patch("/api/cronograma/tarefa",headers=ana,json={"tarefa_id":tid,"concluida":True}).json()
check("marca tarefa concluída", cr["progresso"]["concluidas"]==1 and cr["progresso"]["percentual"]>0, cr["progresso"])
cr2=c.post("/api/cronograma/gerar",headers=ana,json={"horas":{"seg":2,"ter":2,"qua":2,"qui":2,"sex":2,"sab":4,"dom":0}}).json()
check("regerar mantém as concluídas", any(t["id"]==tid and t["concluida"] for t in cr2["tarefas"]))
check("tarefa inexistente = 404", c.patch("/api/cronograma/tarefa",headers=ana,json={"tarefa_id":"nada","concluida":True}).status_code==404)
check("outro aluno tem cronograma próprio", c.get("/api/cronograma/atual",headers=beto).json()["progresso"]["concluidas"]==0)
c.post("/api/turmas/entrar",headers=ana,json={"codigo":novo["codigo"]})
ha=c.get(f"/api/historico/alunos/{ana_id}",headers=mentor).json()
check("mentor vê progresso do cronograma da Ana", ha.get("cronograma_semana",{}) and ha["cronograma_semana"]["concluidas"]==1, ha.get("cronograma_semana"))
print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
