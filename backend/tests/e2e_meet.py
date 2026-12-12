import httpx, uuid, sys
c=httpx.Client(base_url="http://localhost:8077",timeout=30); ok=0; fail=[]
def t(n,cond,info=""):
    global ok
    if cond: ok+=1
    else: fail.append(n); print("FALHOU",n,info)
H={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":"admin@teste.com","senha":"Admin123"}).json()["access_token"]}
em=f"p{uuid.uuid4().hex[:6]}@t.com"; c.post("/api/admin/usuarios",headers=H,json={"nome":"Prof Meet","email":em,"senha":"Senha123","role":"professor"})
HP={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":em,"senha":"Senha123"}).json()["access_token"]}
r=c.post("/api/video/criar-sala",headers=HP,json={"nome":"Aula Meet","link_meet":"meet.google.com/ABC-defg-hij"}); j=r.json()
t("cria sala com meet", r.status_code==200 and j["url"]=="https://meet.google.com/abc-defg-hij" and j["provedor"]=="google_meet", j)
t("link inválido 400", c.post("/api/video/criar-sala",headers=HP,json={"nome":"X","link_meet":"https://evil.com/meet.google.com/abc"}).status_code==400)
t("sem link = jitsi", c.post("/api/video/criar-sala",headers=HP,json={"nome":"Aula Jitsi"}).json()["provedor"]=="jitsi")
salas=c.get("/api/video/salas",headers=HP).json(); s=[x for x in salas if x["nome"]=="Aula Meet"]
t("lista mostra meet", s and s[0]["url"].startswith("https://meet.google.com/") and s[0]["provedor"]=="google_meet", salas)
sid=s[0]["id"]
t("troca link", c.patch(f"/api/video/salas/{sid}/link",headers=HP,json={"link_meet":"https://meet.google.com/xyz-abcd-efg"}).json()["url"].endswith("xyz-abcd-efg"))
ea=f"a{uuid.uuid4().hex[:6]}@t.com"; c.post("/api/admin/usuarios",headers=H,json={"nome":"Al","email":ea,"senha":"Senha123","role":"aluno"})
HA={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":ea,"senha":"Senha123"}).json()["access_token"]}
t("aluno não troca link", c.patch(f"/api/video/salas/{sid}/link",headers=HA,json={"link_meet":None}).status_code==403)
t("remove link volta jitsi", c.patch(f"/api/video/salas/{sid}/link",headers=HP,json={"link_meet":""}).json()["provedor"]=="jitsi")
r=c.post("/api/teleconsulta/criar",headers=HP,json={"nome_pac":"Paciente Meet","link_meet":"https://meet.google.com/aaa-bbbb-ccc"}); j=r.json()
t("tele com meet", r.status_code==200 and j["link_video"]=="https://meet.google.com/aaa-bbbb-ccc", j)
tok=j["link_token"]
i=c.get(f"/api/teleconsulta/sala-info/{tok}").json()
t("sala-info pública", i["provedor"]=="google_meet" and i["link_video"].endswith("aaa-bbbb-ccc"), i)
t("sala-info token ruim 404", c.get("/api/teleconsulta/sala-info/naoexiste").status_code==404)
t("tele link inválido 400", c.post("/api/teleconsulta/criar",headers=HP,json={"nome_pac":"P","link_meet":"zoom.us/j/1"}).status_code==400)
lst=c.get("/api/teleconsulta/atendimentos",headers=HP).json()["atendimentos"]
t("lista tele traz link", any(a.get("link_video") for a in lst))
aid=j["id"]
t("tira link tele", c.patch(f"/api/teleconsulta/atendimentos/{aid}/link",headers=HP,json={"link_meet":None}).json()["link_video"] is None)
t("outro médico não mexe", c.patch(f"/api/teleconsulta/atendimentos/{aid}/link",headers=H,json={"link_meet":None}).status_code==404)
print(f"{ok}/{ok+len(fail)}"); sys.exit(1 if fail else 0)
