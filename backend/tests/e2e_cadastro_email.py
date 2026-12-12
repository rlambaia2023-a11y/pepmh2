# Teste do cadastro com código por e-mail. Suba o backend com: python3 backend/tests/run_fake_email.py (grava os e-mails em /home/claude/tests/emails.jsonl em vez de enviar).
import httpx, json, re, subprocess, sys, time
B="http://localhost:8077"; c=httpx.Client(base_url=B, timeout=30)
ok=fail=0
def check(n, cond, extra=""):
    global ok, fail
    if cond: ok+=1; print("  ✔", n)
    else: fail+=1; print("  ✘", n, str(extra)[:300])
def emails(): 
    try: return [json.loads(l) for l in open("/home/claude/tests/emails.jsonl")]
    except FileNotFoundError: return []
def ultimo_codigo(to):
    for e in reversed(emails()):
        if e["to"]==to and "código" in e["subject"]:
            return re.search(r"(\d{6}) é o seu código", e["subject"]).group(1)
def sql(q): return subprocess.check_output(["psql","-h","/tmp","-p","5433","-U","postgres","-d","tego","-Atc",q],text=True).strip()

print("1) Cadastro envia código")
r=c.post("/api/auth/register",json={"nome":"Bia Souza","email":"Bia@Teste.com","senha":"123456","role":"aluno"}).json()
check("pede confirmação", r.get("precisa_confirmar") and r.get("enviado"), r)
cod=ultimo_codigo("bia@teste.com")
check("e-mail com código de 6 números chegou para a aluna", cod and len(cod)==6, emails()[-1:] )
check("código não fica salvo em texto", cod not in sql("select codigo_hash from email_codigos"))
check("admin ainda não foi avisado", not any(e["to"]=="admin@teste.com" for e in emails()))
r=c.post("/api/auth/login",json={"email":"bia@teste.com","senha":"123456"})
check("login antes de confirmar pede o código", r.status_code==403 and r.json()["detail"].startswith("Confirme seu e-mail"), r.text)
check("senha curta recusada", c.post("/api/auth/register",json={"nome":"X","email":"x@t.com","senha":"123","role":"aluno"}).status_code==400)
check("e-mail inválido recusado", c.post("/api/auth/register",json={"nome":"X","email":"xx","senha":"123456","role":"aluno"}).status_code==400)
check("perfil admin pelo cadastro público recusado", c.post("/api/auth/register",json={"nome":"X","email":"y@t.com","senha":"123456","role":"admin"}).status_code==400)

print("2) Código")
errado="000000" if cod!="000000" else "111111"
r=c.post("/api/auth/confirmar-email",json={"email":"bia@teste.com","codigo":errado})
check("código errado avisa tentativas restantes", r.status_code==400 and "4 tentativas" in r.json()["detail"], r.text)
r=c.post("/api/auth/reenviar-codigo",json={"email":"bia@teste.com"})
check("reenvio respeita espera de 60s", r.status_code==429 and "Aguarde" in r.json()["detail"], r.text)
r=c.post("/api/auth/confirmar-email",json={"email":"bia@teste.com","codigo":cod}); time.sleep(1)
check("código certo confirma", r.status_code==200 and r.json()["ok"], r.text)
check("admin é avisado depois da confirmação", any(e["to"]=="admin@teste.com" and "Novo cadastro" in e["subject"] and "/admin" in e["html"] for e in emails()))
check("código não serve de novo", c.post("/api/auth/confirmar-email",json={"email":"bia@teste.com","codigo":cod}).json().get("ja_confirmado"))
r=c.post("/api/auth/login",json={"email":"bia@teste.com","senha":"123456"})
check("agora o login diz que aguarda aprovação", r.status_code==403 and "aprovação" in r.json()["detail"], r.text)

print("3) Limite de tentativas e expiração")
c.post("/api/auth/register",json={"nome":"Caio","email":"caio@t.com","senha":"123456","role":"mentor"})
cc=ultimo_codigo("caio@t.com"); errado="000000" if cc!="000000" else "111111"
for _ in range(5): c.post("/api/auth/confirmar-email",json={"email":"caio@t.com","codigo":errado})
r=c.post("/api/auth/confirmar-email",json={"email":"caio@t.com","codigo":cc})
check("após 5 erros, nem o certo vale", r.status_code==429, r.text)
sql("update email_codigos set enviado_em = now() - interval '2 minutes' where usuario_id=(select id from usuarios where email='caio@t.com')")
check("reenvio libera depois de 60s", c.post("/api/auth/reenviar-codigo",json={"email":"caio@t.com"}).status_code==200)
cc2=ultimo_codigo("caio@t.com")
check("código novo é diferente ou válido", c.post("/api/auth/confirmar-email",json={"email":"caio@t.com","codigo":cc2}).status_code==200)
c.post("/api/auth/register",json={"nome":"Duda","email":"duda@t.com","senha":"123456","role":"aluno"})
sql("update email_codigos set expira_em = now() - interval '1 minute' where usuario_id=(select id from usuarios where email='duda@t.com')")
r=c.post("/api/auth/confirmar-email",json={"email":"duda@t.com","codigo":ultimo_codigo("duda@t.com")})
check("código expirado recusado", r.status_code==400 and "expirou" in r.json()["detail"], r.text)
r=c.post("/api/auth/register",json={"nome":"Duda","email":"duda@t.com","senha":"123456","role":"aluno"}).json()
check("cadastrar de novo sem confirmar reenvia código (não trava)", r.get("precisa_confirmar") and "código novo" in r.get("message",""), r)
check("reenvio para e-mail inexistente não revela nada", c.post("/api/auth/reenviar-codigo",json={"email":"ninguem@t.com"}).status_code==200)

print("4) Aprovação pelo admin")
adm={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":"admin@teste.com","senha":"Admin123"}).json()["access_token"]}
lst=c.get("/api/admin/usuarios",headers=adm).json()
bia=next(u for u in lst if u["email"]=="bia@teste.com")
check("admin vê pendente com e-mail confirmado", bia["cadastro_status"]=="pendente" and bia["email_confirmado"] is True, bia)
duda=next(u for u in lst if u["email"]=="duda@t.com")
check("admin vê quem não confirmou", duda["email_confirmado"] is False)
r=c.post(f"/api/admin/usuarios/{bia['id']}/aprovar",headers=adm); time.sleep(0.5)
check("aprovar funciona", r.status_code==200)
check("aluna recebe e-mail de aprovação", any(e["to"]=="bia@teste.com" and "aprovado" in e["subject"] for e in emails()))
check("aluna entra", c.post("/api/auth/login",json={"email":"bia@teste.com","senha":"123456"}).status_code==200)
r=c.post(f"/api/admin/usuarios/{duda['id']}/rejeitar",headers=adm); time.sleep(0.5)
check("rejeitar avisa por e-mail", r.status_code==200 and any(e["to"]=="duda@t.com" and "Sobre o seu cadastro" in e["subject"] for e in emails()))
r=c.post("/api/admin/teste-email",headers=adm).json()
check("botão de teste de e-mail", r.get("ok") and r.get("para")=="admin@teste.com", r)
bia_h={"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":"bia@teste.com","senha":"123456"}).json()["access_token"]}
check("aluno não usa teste de e-mail", c.post("/api/admin/teste-email",headers=bia_h).status_code==403)
check("usuários antigos/criados pelo admin não precisam confirmar", sql("select email_confirmado from usuarios where email='admin@teste.com'")=="t")
print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
