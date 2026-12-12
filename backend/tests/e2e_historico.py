# Teste ponta a ponta do histórico (aluno/professor/mentor/admin).
# Rodar com o backend em http://localhost:8077, banco vazio, MASTER_EMAIL=admin@teste.com MASTER_SENHA=Admin123.
import httpx, subprocess, sys
B="http://localhost:8077"; c=httpx.Client(base_url=B, timeout=30)
ok=fail=0
def check(nome, cond, extra=""):
    global ok, fail
    if cond: ok+=1; print("  ✔", nome)
    else: fail+=1; print("  ✘", nome, extra)
def login(e,s):
    r=c.post("/api/auth/login",json={"email":e,"senha":s}); r.raise_for_status(); return {"Authorization":"Bearer "+r.json()["access_token"]}
adm=login("admin@teste.com","Admin123")
for nome,email,role in [("Aluna Ana","ana@t.com","aluno"),("Aluno Beto","beto@t.com","aluno"),("Prof Carla","carla@t.com","professor"),("Mentor Davi","davi@t.com","mentor")]:
    c.post("/api/admin/usuarios",headers=adm,json={"nome":nome,"email":email,"senha":"Senha123","role":role})
ana,beto,prof,mentor=[login(e,"Senha123") for e in ["ana@t.com","beto@t.com","carla@t.com","davi@t.com"]]

# questões no banco (como se geradas pela IA)
sql="""insert into tego_questoes (area_id,topico,dificuldade,enunciado,alternativa_a,alternativa_b,alternativa_c,alternativa_d,gabarito,explicacao)
select a, 't'||a, 'medio', 'Enunciado '||a||'-'||g, 'a','b','c','d', 'B', 'x' from generate_series(1,12) a, generate_series(1,2) g returning id, area_id"""
ids=[l.split("|") for l in subprocess.check_output(["psql","-h","/tmp","-p","5433","-U","postgres","-d","tego","-Atc",sql],text=True).split("\n") if "|" in l]
print("1) Registro de respostas")
r=c.post("/api/tego/resposta",headers=ana,json={"questao_id":ids[0][0],"resposta":"B","gabarito":"A","tempo_segundos":40})
check("gabarito vem do banco, não do navegador", r.status_code==200 and r.json()["correta"] is True and r.json()["gabarito"]=="B", r.text)
check("distribuição das alternativas", r.json()["distribuicao"]=={"B":100}, r.text)
# Ana: 24 respostas, acerta obstetrícia (1,2,12), erra metade da gineco
for qid,aid in ids[1:]:
    aid=int(aid); resp="B" if aid in (1,2,12) or aid%2==0 else "C"
    c.post("/api/tego/resposta",headers=ana,json={"questao_id":qid,"resposta":resp,"tempo_segundos":60})
for qid,aid in ids[:12]:
    c.post("/api/tego/resposta",headers=beto,json={"questao_id":qid,"resposta":"A","tempo_segundos":90})
r=c.post("/api/tego/resposta",headers=beto,json={"area_id":3,"topico":"HPV","resposta":"C","gabarito":"C"})
check("questão sem id usa gabarito enviado", r.json().get("correta") is True, r.text)
check("resposta inválida é recusada", c.post("/api/tego/resposta",headers=beto,json={"resposta":"Z","gabarito":"A"}).status_code==400)
check("sem login é recusado", c.post("/api/tego/resposta",json={"resposta":"A","gabarito":"A"}).status_code==401)

print("2) Histórico do aluno (/historico/me)")
h=c.get("/api/historico/me",headers=ana).json()
k=h["kpis"]
check("total de questões = 24", k["questoes"]==24, k)
check("taxa calculada", k["taxa"] is not None and 0<k["taxa"]<=100, k)
check("tempo médio", k["tempo_medio_segundos"] in (59,60), k)
check("sequência de dias = 1", k["sequencia_dias"]==1, k)
ga=h["grandes_areas"]
check("obstetrícia 100% e atinge meta", ga["obstetricia"]["taxa"]==100.0 and ga["obstetricia"]["atingiu_meta"], ga)
check("ginecologia separada", ga["ginecologia"]["total"]==18, ga)
check("12 áreas no detalhe", len(h["por_area"])==12)
check("linha do tempo com questões", len(h["timeline"])>=24 and h["timeline"][0]["tipo"]=="questao")
check("comparação com a turma", h["comparacao_turma"]["alunos_na_comparacao"]==2 and h["comparacao_turma"]["percentil"]==100, h["comparacao_turma"])
check("aluno não tem bloco de docência", "docencia" not in h)

print("3) Data da prova")
check("salva data", c.patch("/api/historico/preferencias",headers=ana,json={"data_prova":"2027-07-25"}).status_code==200)
p=c.get("/api/historico/me",headers=ana).json()["preferencias"]
check("dias até a prova", p["data_prova"]=="2027-07-25" and p["dias_ate_prova"]>0, p)
check("data inválida recusada", c.patch("/api/historico/preferencias",headers=ana,json={"data_prova":"25/07"}).status_code==400)

print("4) Flashcards com repetição espaçada")
fid=subprocess.check_output(["psql","-h","/tmp","-p","5433","-U","postgres","-d","tego","-Atc",
  "insert into tego_flashcards_v2 (usuario_id,frente,verso) select id,'F','V' from usuarios where email='ana@t.com' returning id"],text=True).split()[0]
check("pendente aparece", len(c.get("/api/tego/flashcards/pendentes",headers=ana).json()["cards"])==1)
r=c.post("/api/tego/flashcards/atualizar",headers=ana,json={"flashcard_id":fid,"qualidade":5})
check("revisão salva no cartão", r.status_code==200 and len(c.get("/api/tego/flashcards/pendentes",headers=ana).json()["cards"])==0, r.text)
check("outro usuário não mexe no cartão", c.post("/api/tego/flashcards/atualizar",headers=beto,json={"flashcard_id":fid,"qualidade":0}).status_code==200 and c.get("/api/historico/me",headers=ana).json()["flashcards"]["revisoes"]==1)

print("5) Mentoria: sala do professor e presença")
sala=c.post("/api/video/criar-sala",headers=prof,json={"nome":"Aula Pré-eclâmpsia"}).json()
for hh in (ana,beto,prof):
    c.post("/api/historico/presenca",headers=hh,json={"jitsi_room_id":sala["sala_id"],"nome":sala["nome"]})
r=c.post("/api/historico/presenca",headers=ana,json={"jitsi_room_id":sala["sala_id"]})
check("presença repetida não duplica", r.json()["status"]=="ja_registrado", r.text)
h=c.get("/api/historico/me",headers=ana).json()
check("aula aparece no histórico do aluno", h["kpis"]["aulas_assistidas"]==1 and h["aulas"][0]["professor_nome"]=="Prof Carla", h["aulas"])
hp=c.get("/api/historico/me",headers=prof).json()
d=hp.get("docencia",{})
check("professor vê sala criada", d.get("salas_criadas")==1, d)
check("professor vê 2 alunos atendidos", d.get("alunos_atendidos")==2 and d.get("presencas_recebidas")==2, d)
check("mentor tem bloco de docência", "docencia" in c.get("/api/historico/me",headers=mentor).json())

print("6) Visão do professor/mentor sobre os alunos (via turma)")
t=c.post("/api/turmas/",headers=mentor,json={"nome":"Turma teste"}).json()
for hh in (ana,beto,prof): c.post("/api/turmas/entrar",headers=hh,json={"codigo":t["codigo"]})
for nome,hh in (("professor",prof),("mentor",mentor),("admin",adm)):
    r=c.get("/api/historico/alunos",headers=hh)
    check(f"{nome} lista alunos", r.status_code==200 and len(r.json()["alunos"])==2, r.text[:200])
check("aluno NÃO acessa lista de alunos", c.get("/api/historico/alunos",headers=ana).status_code==403)
lst=c.get("/api/historico/alunos",headers=mentor).json()["alunos"]
beto_row=next(a for a in lst if a["nome"]=="Aluno Beto"); ana_row=next(a for a in lst if a["nome"]=="Aluna Ana")
check("alerta de acerto baixo para Beto", any("abaixo" in x for x in beto_row["alertas"]), beto_row)
r=c.get(f"/api/historico/alunos/{ana_row['id']}",headers=mentor)
check("mentor abre histórico da Ana", r.status_code==200 and r.json()["kpis"]["questoes"]==24)
check("aluno NÃO abre histórico de outro", c.get(f"/api/historico/alunos/{ana_row['id']}",headers=beto).status_code==403)
check("id inexistente = 404", c.get("/api/historico/alunos/00000000-0000-0000-0000-000000000000",headers=mentor).status_code==404)
check("id malformado = 404", c.get("/api/historico/alunos/abc",headers=mentor).status_code==404)
r=c.post(f"/api/historico/alunos/{ana_row['id']}/anotacoes",headers=mentor,json={"texto":"Reforçar Uroginecologia"})
check("mentor anota", r.status_code==200)
an=c.get(f"/api/historico/alunos/{ana_row['id']}",headers=prof).json()["anotacoes"]
check("professor vê anotação do mentor", an and an[0]["autor_nome"]=="Mentor Davi", an)
check("aluno NÃO anota", c.post(f"/api/historico/alunos/{ana_row['id']}/anotacoes",headers=beto,json={"texto":"x"}).status_code==403)

print("7) Rotas antigas continuam funcionando")
for path in ["/api/tego/historico","/api/mentoria/aulas","/api/mentoria/stats","/api/relatos/","/api/admin/meu-banco","/api/video/salas","/api/tego/areas"]:
    r=c.get(path,headers=ana); check(f"GET {path}", r.status_code==200, r.status_code)
print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
