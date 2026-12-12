import httpx, uuid, sys
B="http://localhost:8077"; ok=0; fail=[]
def t(nome, cond):
    global ok
    if cond: ok+=1
    else: fail.append(nome); print("FALHOU:", nome)
c=httpx.Client(base_url=B, timeout=30)
r=c.post("/api/auth/login", json={"email":"admin@teste.com","senha":"Admin123"}); t("admin login", r.status_code==200)
H={"Authorization":"Bearer "+r.json()["access_token"]}
me=c.get("/api/auth/me",headers=H).json(); aid=me.get("id") or me.get("usuario",{}).get("id")
# senha curta
t("criar senha curta 400", c.post("/api/admin/usuarios",headers=H,json={"nome":"X","email":f"x{uuid.uuid4().hex[:6]}@t.com","senha":"123","role":"aluno"}).status_code==400)
em=f"m{uuid.uuid4().hex[:6]}@t.com"
r=c.post("/api/admin/usuarios",headers=H,json={"nome":"Mentor A","email":em,"senha":"Senha123","role":"mentor"}); t("criar mentor", r.status_code in (200,201)); 
uid=r.json().get("id")
t("troca senha curta 400", c.patch(f"/api/admin/usuarios/{uid}/senha",headers=H,json={"nova_senha":"12"}).status_code==400)
t("id inválido 422", c.patch("/api/admin/usuarios/abc",headers=H,json={"ativo":False}).status_code==422)
t("admin não se desativa", c.patch(f"/api/admin/usuarios/{aid}",headers=H,json={"ativo":False}).status_code==400)
t("admin não perde role", c.patch(f"/api/admin/usuarios/{aid}",headers=H,json={"role":"aluno"}).status_code==400)
t("admin não se exclui", c.delete(f"/api/admin/usuarios/{aid}",headers=H).status_code==400)
t("desativar outro ok", c.patch(f"/api/admin/usuarios/{uid}",headers=H,json={"ativo":False}).status_code==200)
c.patch(f"/api/admin/usuarios/{uid}",headers=H,json={"ativo":True})
# mentor salas escopo
r=c.post("/api/auth/login", json={"email":em,"senha":"Senha123"}); HM={"Authorization":"Bearer "+r.json()["access_token"]}
t("sala nome vazio 422", c.post("/api/video/criar-sala",headers=HM,json={"nome":"","max_participantes":5}).status_code==422)
r=c.post("/api/video/criar-sala",headers=HM,json={"nome":"Sala do Mentor A","max_participantes":8}); t("mentor cria sala", r.status_code in (200,201))
ea=f"a{uuid.uuid4().hex[:6]}@t.com"
c.post("/api/admin/usuarios",headers=H,json={"nome":"Aluno Fora","email":ea,"senha":"Senha123","role":"aluno"})
HA={"Authorization":"Bearer "+c.post("/api/auth/login", json={"email":ea,"senha":"Senha123"}).json()["access_token"]}
nomes=lambda h:[s.get("nome") for s in (lambda j: j if isinstance(j,list) else j.get("salas",[]))(c.get("/api/video/salas",headers=h).json())]
t("aluno sem turma não vê sala", "Sala do Mentor A" not in nomes(HA))
t("admin vê sala", "Sala do Mentor A" in nomes(H))
t("mentor vê sua sala", "Sala do Mentor A" in nomes(HM))
# turma: aluno entra e passa a ver
tr=c.post("/api/turmas/",headers=HM,json={"nome":"Turma Audit"}).json(); cod=tr.get("codigo") or tr.get("turma",{}).get("codigo")
t("aluno entra turma", c.post("/api/turmas/entrar",headers=HA,json={"codigo":cod}).status_code==200)
t("aluno da turma vê sala", "Sala do Mentor A" in nomes(HA))
# aulas / relatos validações
t("aula status inválido 400", c.post("/api/mentoria/aulas",headers=HA,json={"titulo":"A","data_aula":"2026-12-01T10:00:00","status":"xx"}).status_code==400)
t("aula data inválida 400", c.post("/api/mentoria/aulas",headers=HA,json={"titulo":"A","data_aula":"ontem"}).status_code==400)
t("aula avaliacao 9 400", c.post("/api/mentoria/aulas",headers=HA,json={"titulo":"A","data_aula":"2026-12-01T10:00:00","avaliacao":9}).status_code in (400,422))
t("aula ok", c.post("/api/mentoria/aulas",headers=HA,json={"titulo":"Aula 1","data_aula":"2026-12-01T10:00:00Z"}).status_code in (200,201))
t("aula id inválido 404", c.delete("/api/mentoria/aulas/zzz",headers=HA).status_code==404)
t("relato status inválido", c.post("/api/relatos/",headers=HA,json={"titulo":"R","apresentacao":"x","status":"bla"}).status_code==400)
t("relato vazio", c.post("/api/relatos/",headers=HA,json={"titulo":" ","apresentacao":"x"}).status_code==400)
t("relato ok", c.post("/api/relatos/",headers=HA,json={"titulo":"Caso","apresentacao":"G2P1"}).status_code in (200,201))
# brute force
alvo=f"b{uuid.uuid4().hex[:6]}@t.com"
c.post("/api/admin/usuarios",headers=H,json={"nome":"Bf","email":alvo,"senha":"Senha123","role":"aluno"})
codes=[c.post("/api/auth/login",json={"email":alvo,"senha":"errada"}).status_code for _ in range(9)]
t("8 erros 401 depois 429", codes[:8]==[401]*8 and codes[8]==429)
t("bloqueado mesmo com senha certa", c.post("/api/auth/login",json={"email":alvo,"senha":"Senha123"}).status_code==429)
t("sem token 401", c.get("/api/video/salas").status_code==401)
print(f"{ok}/{ok+len(fail)}"); sys.exit(1 if fail else 0)
