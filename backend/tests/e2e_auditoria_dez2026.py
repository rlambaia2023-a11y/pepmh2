# Auditoria dez/2026: confere as correções. Suba o backend com backend/tests/run_fake_email.py (banco vazio).
import httpx, subprocess, sys, uuid
B="http://localhost:8077"; c=httpx.Client(base_url=B, timeout=60)
ok=fail=0
def check(n, cond, extra=""):
    global ok, fail
    if cond: ok+=1; print("  ✔", n)
    else: fail+=1; print("  ✘", n, extra)
def sql(q): return subprocess.check_output(["psql","-h","/tmp","-p","5433","-U","postgres","-d","tego","-Atc",q],text=True).strip()
def login(e,s):
    r=c.post("/api/auth/login",json={"email":e,"senha":s}); r.raise_for_status(); return {"Authorization":"Bearer "+r.json()["access_token"]}
adm=login("admin@teste.com","Admin123")

print("Autenticação")
check("token com id que não é UUID = 401 (não 500)",
      c.get("/api/auth/me",headers={"Authorization":"Bearer "+__import__("jwt").encode({"sub":"abc","exp":9999999999},"teste-local",algorithm="HS256")}).status_code==401)
check("cadastro sem nome = 400", c.post("/api/auth/register",json={"nome":" ","email":"x@y.com","senha":"Senha123"}).status_code==400)
em=f"z{uuid.uuid4().hex[:6]}@t.com"
c.post("/api/admin/usuarios",headers=adm,json={"nome":"Zé","email":em,"senha":"Senha123","role":"aluno"})
for _ in range(8): c.post("/api/auth/token",data={"username":em,"password":"errada"})
check("/token bloqueia após 8 erros", c.post("/api/auth/token",data={"username":em,"password":"Senha123"}).status_code==429)

print("Admin")
r=c.post("/api/auth/register",json={"nome":"Pendente Silva","email":"pend@t.com","senha":"Senha123"})
uid=sql("select id from usuarios where email='pend@t.com'")
r=c.patch(f"/api/admin/usuarios/{uid}",headers=adm,json={"ativo":True})
st=sql(f"select cadastro_status||'|'||email_confirmado from usuarios where id='{uid}'")
check("ativar pelo painel aprova e libera o login", st in ("aprovado|t","aprovado|true"), st)
check("e a pessoa consegue entrar", c.post("/api/auth/login",json={"email":"pend@t.com","senha":"Senha123"}).status_code==200)
check("senha de usuário inexistente = 404",
      c.patch(f"/api/admin/usuarios/{uuid.uuid4()}/senha",headers=adm,json={"nova_senha":"Senha123"}).status_code==404)

print("TEGO")
al=login(em,"Senha123") if False else login("pend@t.com","Senha123")
check("dificuldade inválida = 400", c.post("/api/tego/gerar-questao",headers=al,json={"area_id":1,"dificuldade":"x"}).status_code==400)
check("flashcards acima de 30 = 422", c.post("/api/tego/flashcards/gerar",headers=al,json={"area_id":1,"topico":"x","quantidade":500}).status_code==422)
check("tópico gigante = 422", c.post("/api/tego/resumo",headers=al,json={"area_id":1,"topico":"x"*500}).status_code==422)
check("adaptativo com dado ruim = 400", c.post("/api/tego/simulado/adaptativo",headers=al,json={"desempenho":[{"area_id":"a"}]}).status_code==400)
r=c.post("/api/tego/simulado/adaptativo",headers=al,json={"desempenho":[],"total_questoes":50})
check("adaptativo sem histórico funciona", r.status_code==200 and r.json()["total"]==50, r.text)
check("resultado sem respostas = 400", c.post("/api/tego/simulado/resultado",headers=al,json={"respostas":[]}).status_code==400)
r=c.post("/api/tego/simulado/resultado",headers=al,json={"respostas":[{"area_id":1,"correta":True},{"area_id":2,"correta":False},{"area_id":3,"correta":True},{"area_id":3,"correta":True}]})
sid=r.json().get("simulado_id")
nota=sql(f"select total_respondidas||'|'||total_acertos||'|'||nota_percentual from tego_simulados_v2 where id='{sid}'") if sid else ""
check("resultado do simulado grava a nota certa (antes sempre 0)", nota.startswith("4|3|75"), nota)

print("Relato / mentoria / teleconsulta")
check("relato com id inválido = 404", c.get("/api/relatos/abc",headers=al).status_code==404)
rid=c.post("/api/relatos/",headers=al,json={"titulo":"T","apresentacao":"A"}).json()["id"]
sql(f"update relatos_clinicos set analise_ia='análise boa' where id='{rid}'")
r=c.post(f"/api/relatos/{rid}/analisar",headers=al)
check("IA fora do ar não apaga a análise anterior", r.status_code==503 and sql(f"select analise_ia from relatos_clinicos where id='{rid}'")=="análise boa", r.text)
check("aula com professor vazio salva", c.post("/api/mentoria/aulas",headers=al,json={"titulo":"Aula","data_aula":"2026-12-01T10:00:00","professor_id":"","sala_id":""}).status_code==200)
check("aula com professor inválido = 400", c.post("/api/mentoria/aulas",headers=al,json={"titulo":"Aula","data_aula":"2026-12-01T10:00:00","professor_id":"xx"}).status_code==400)
check("aluno não registra atendimento = 403", c.post("/api/teleconsulta/atendimento",headers=al,json={"paciente_nome":"P","data_hora":"ontem"}).status_code==403)
check("atendimento com data inválida = 400", c.post("/api/teleconsulta/atendimento",headers=adm,json={"paciente_nome":"P","data_hora":"ontem"}).status_code==400)

print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
