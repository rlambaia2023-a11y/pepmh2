import httpx, uuid, sys
c=httpx.Client(base_url="http://localhost:8077",timeout=30); ok=0; fail=[]
def t(n,cond,info=""):
    global ok
    if cond: ok+=1
    else: fail.append(n); print("FALHOU",n,info)
H={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":"admin@teste.com","senha":"Admin123"}).json()["access_token"]}
p=c.get("/api/video/sala-principal",headers=H).json()
t("principal tem as duas", p["url_meet"] and p["url_jitsi"].startswith("https://meet.jit.si/"), p)
t("só jitsi", c.patch("/api/video/sala-principal/link",headers=H,json={"link_meet":""}).json()["url_meet"] is None)
t("lista reflete só jitsi", c.get("/api/video/salas",headers=H).json()[0]["provedor"]=="jitsi")
t("volta meet", c.patch("/api/video/sala-principal/link",headers=H,json={"link_meet":"https://meet.google.com/jye-fkya-bfa"}).json()["url_meet"].endswith("jye-fkya-bfa"))
t("link inválido", c.patch("/api/video/sala-principal/link",headers=H,json={"link_meet":"https://x.com"}).status_code==400)
em=f"p{uuid.uuid4().hex[:6]}@t.com"; c.post("/api/admin/usuarios",headers=H,json={"nome":"Prof","email":em,"senha":"Senha123","role":"professor"})
HP={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":em,"senha":"Senha123"}).json()["access_token"]}
t("professor não muda principal", c.patch("/api/video/sala-principal/link",headers=HP,json={"link_meet":""}).status_code==403)
j=c.post("/api/video/criar-sala",headers=HP,json={"nome":"S","link_meet":"https://meet.google.com/aaa-bbbb-ccc"}).json()
t("sala nova tem as duas", j["url_meet"] and j["url_jitsi"], j)
t("sem login 401", c.get("/api/video/sala-principal").status_code==401)
print(f"{ok}/{ok+len(fail)}"); sys.exit(1 if fail else 0)
