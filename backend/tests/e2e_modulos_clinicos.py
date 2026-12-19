# Auditoria dos módulos clínicos (prontuário, pré-natal, agenda, teleconsulta). Suba o backend com backend/tests/run_fake_email.py.
import httpx, subprocess, sys, datetime as dt
B="http://localhost:8077"; c=httpx.Client(base_url=B, timeout=30)
ok=fail=0
def check(n, cond, extra=""):
    global ok, fail
    if cond: ok+=1; print("  ✔", n)
    else: fail+=1; print("  ✘", n, str(extra)[:300])
def sql(q): return subprocess.check_output(["psql","-h","/tmp","-p","5433","-U","postgres","-d","tego","-Atc",q],text=True).strip()
def login(e,s): return {"Authorization":"Bearer "+c.post("/api/auth/login",json={"email":e,"senha":s}).json()["access_token"]}
adm=login("admin@teste.com","Admin123")
for n,e in [("Dra Ana","ana@m.com"),("Dr Bruno","bruno@m.com")]:
    c.post("/api/admin/usuarios",headers=adm,json={"nome":n,"email":e,"senha":"Senha123","role":"professor"})
A=login("ana@m.com","Senha123"); Bh=login("bruno@m.com","Senha123")
hoje=dt.date.today()
def d(n): return (hoje-dt.timedelta(days=n)).isoformat()

print("1) Login obrigatório")
for m,p,b in [("POST","/api/prontuario/criar",{"texto_livre":"x"}),("GET","/api/prontuario/lista",None),
              ("POST","/api/ia/soap",{"texto_livre":"x"}),("POST","/api/ia/diagnostico-diferencial",{"descricao":"x"}),
              ("POST","/api/prenatal/ig-dpp",{"dum":d(70)}),("POST","/api/prenatal/consulta",{"texto_livre":"x","ig_semanas":20}),
              ("POST","/api/teleconsulta/notas",{"teleconsulta_id":"x","notas":"y"}),("POST","/api/teleconsulta/status",{"teleconsulta_id":"x","novo_status":"encerrada"}),
              ("POST","/api/teleconsulta/espera/admitir",{"teleconsulta_id":"x"}),("POST","/api/agenda/consulta",{"tipo":"pre_natal","data_hora":"2027-01-01T10:00"}),
              ("GET","/api/agenda/minha-agenda",None)]:
    r=c.request(m,p,json=b); check(f"{m} {p} sem login = 401", r.status_code==401, r.status_code)
check("sala de espera é pública (token inválido = 404, não 401)", c.post("/api/teleconsulta/espera/entrar",json={"link_token":"nada","nome_pac":"P"}).status_code==404)

print("2) Pré-natal — IG/DPP")
r=c.post("/api/prenatal/ig-dpp",headers=A,json={"dum":d(70)})
check("DUM de 70 dias = 10s0d", r.status_code==200 and r.json()["ig_adotada"]["semanas"]==10 and r.json()["ig_adotada"]["dias"]==0, r.text)
# USG feita há 126 dias com 12s0d (=84 d); DUM dá 84+126+10 dias → diferença 10 d > limite 7 (USG de 12s) → adota USG
r=c.post("/api/prenatal/ig-dpp",headers=A,json={"dum":d(84+126+10),"usg_semanas":12,"usg_dias":0,"data_usg":d(126)}).json()
check("USG de 12s com 10 dias de diferença redata (limite 7, pela IG do exame)", "USG" in r["justificativa"] and "limite de 7" in r["justificativa"], r.get("justificativa"))
r=c.post("/api/prenatal/ig-dpp",headers=A,json={"dum":d(56+6+10),"usg_semanas":8,"usg_dias":0,"data_usg":d(10)}).json()
check("USG <9s: 6 dias de diferença já redata (limite 5)", r["justificativa"].startswith("USG") and "limite de 5" in r["justificativa"], r["justificativa"])
r=c.post("/api/prenatal/ig-dpp",headers=A,json={"dum":d(140+9+7),"usg_semanas":20,"usg_dias":0,"data_usg":d(7)}).json()
check("USG de 20s com 9 dias de diferença mantém DUM (limite 10)", r["justificativa"].startswith("DUM"), r["justificativa"])
r=c.post("/api/prenatal/ig-dpp",headers=A,json={"usg_semanas":24,"usg_dias":0,"data_usg":d(0)}).json()
check("USG ≥22s avisa datação subótima", "subótima" in r["justificativa"], r["justificativa"])
for nome,body in [("DUM futura",{"dum":(hoje+dt.timedelta(days=3)).isoformat()}),("sem dados",{}),("data inválida",{"dum":"25/10/2026"}),
                  ("USG sem data",{"usg_semanas":12}),("USG futura",{"usg_semanas":12,"data_usg":(hoje+dt.timedelta(days=1)).isoformat()}),
                  ("USG 60 semanas",{"usg_semanas":60,"data_usg":d(1)})]:
    r=c.post("/api/prenatal/ig-dpp",headers=A,json=body); check(f"{nome} → 400 com mensagem", r.status_code==400 and r.json().get("detail"), r.text)

print("3) Pré-natal — alertas clínicos")
def alertas(**kw):
    r=c.post("/api/prenatal/consulta",headers=A,json={"texto_livre":"consulta de rotina","ig_semanas":kw.pop("ig",26),**kw}); return r, " | ".join(a["mensagem"] for a in r.json().get("alertas",[]))
r,t=alertas(glicemia_jejum=100); check("jejum 100 = DMG (sem pedir TTGO)", "DIABETES GESTACIONAL" in t, t)
r,t=alertas(glicemia_jejum=130); check("jejum 130 = diabetes diagnosticado na gestação", "DIAGNOSTICADO" in t, t)
r,t=alertas(ttgo_1h=185); check("TTGO 1h 185 = DMG", "TTGO" in t and "1h = 185" in t, t)
r,t=alertas(ttgo_2h=210); check("TTGO 2h 210 = diabetes", "DIAGNOSTICADO" in t, t)
r,t=alertas(ig=16,pa_sistolica=145,pa_diastolica=95); check("PA 145/95 com 16s = considerar hipertensão crônica", "crônica" in t, t)
r,t=alertas(pa_sistolica=165,pa_diastolica=100); check("PA 165 = grave + sulfato de magnésio", "GRAVE" in t and "magnésio" in r.text, t)
r,t=alertas(peso_atual=62,peso_anterior=60.5); check("+1,5 kg em 4 semanas não alarma", "peso" not in t.lower(), t)
r,t=alertas(peso_atual=65,peso_anterior=60,semanas_desde_ultima=2); check("+5 kg em 2 semanas = abrupto", "abrupto" in t, t)
r,t=alertas(ig=28,colo_mm=20); check("colo 20 mm com 28s = risco de prematuridade (não progesterona)", "após 24 semanas" in t and "Progesterona" not in r.text, t)
r,t=alertas(ig=20,colo_mm=20); check("colo 20 mm com 20s = progesterona", "Colo curto" in t and "Progesterona" in r.text, t)
r,t=alertas(ig=41); check("41 semanas = gestação prolongada", "PROLONGADA" in t, t)
check("consulta gravada com dono", sql("select count(*) from consultas_prenatal_usuario where usuario_id=(select id from usuarios where email='ana@m.com')")!="0")
check("tabela antiga sem dono não recebe mais nada", sql("select count(*) from consultas_prenatal")=="0")
check("IG inválida na consulta = 400", c.post("/api/prenatal/consulta",headers=A,json={"texto_livre":"x","ig_semanas":60}).status_code==400)
r=c.post("/api/agenda/retorno-prenatal",headers=A,json={"ig_semanas":41}).json()
check("retorno com 41s = em até 48 h (antes: 2 semanas)", r["dias_ate_proximo"]==2, r)
check("retorno com 30s = quinzenal", c.post("/api/agenda/retorno-prenatal",headers=A,json={"ig_semanas":30}).json()["dias_ate_proximo"]==14)
r=c.post("/api/prenatal/dmg",headers=A,json={"ttgo_2h":160}).json()
check("DMG só com TTGO (sem jejum) é diagnosticado", "GESTACIONAL" in r["diagnostico"], r)

print("4) Prontuário")
r=c.post("/api/prontuario/criar",headers=A,json={"paciente_nome":"Maria Silva","tipo":"pre_natal","texto_livre":"G2P1, 28s, PA 120/80","soap":"S: ... P: ...","fonte":"gemini"})
pid=r.json().get("id"); check("salva prontuário", r.status_code==200 and pid, r.text)
c.post("/api/prontuario/criar",headers=Bh,json={"paciente_nome":"Joana","texto_livre":"consulta"})
l=c.get("/api/prontuario/lista",headers=A).json()["prontuarios"]
check("lista só os da Dra Ana", [p["paciente_nome"] for p in l]==["Maria Silva"], l)
check("busca por paciente", len(c.get("/api/prontuario/lista?busca=maria",headers=A).json()["prontuarios"])==1)
check("Dra Ana abre o seu", c.get(f"/api/prontuario/{pid}",headers=A).json().get("soap")=="S: ... P: ...")
check("Dr Bruno NÃO abre o da Dra Ana", c.get(f"/api/prontuario/{pid}",headers=Bh).status_code==404)
check("texto vazio = 400/422", c.post("/api/prontuario/criar",headers=A,json={"texto_livre":"  "}).status_code in (400,422))

print("5) Agenda")
r=c.post("/api/agenda/consulta",headers=A,json={"paciente":"Maria Silva","tipo":"pre_natal","data_hora":"2027-03-10T09:00:00","motivo":"rotina","ig_prevista":"28s"})
cons=r.json().get("consulta",{}); check("agenda consulta", r.status_code==200 and cons.get("id"), r.text)
check("nome da paciente gravado certo (antes ia o motivo)", cons.get("paciente")=="Maria Silva" and cons.get("motivo")=="rotina" and cons.get("ig_prevista")=="28s", cons)
check("sem nome = 400", c.post("/api/agenda/consulta",headers=A,json={"tipo":"pre_natal","data_hora":"2027-03-10T09:00"}).status_code==400)
check("tipo inválido = 400", c.post("/api/agenda/consulta",headers=A,json={"paciente":"X","tipo":"abc","data_hora":"2027-03-10T09:00"}).status_code==400)
check("data inválida = 400", c.post("/api/agenda/consulta",headers=A,json={"paciente":"X","tipo":"retorno","data_hora":"amanhã"}).status_code==400)
check("aceita data com Z (do navegador)", c.post("/api/agenda/consulta",headers=A,json={"paciente":"Y","tipo":"retorno","data_hora":"2027-03-11T12:00:00.000Z"}).status_code==200)
ag=c.get("/api/agenda/minha-agenda",headers=A).json()["consultas"]
check("lista as 2 consultas da Dra Ana", len(ag)==2, ag)
check("Dr Bruno não vê a agenda dela", c.get("/api/agenda/minha-agenda",headers=Bh).json()["consultas"]==[])
r=c.patch(f"/api/agenda/consulta/{cons['id']}",headers=A,json={"status":"confirmada"})
check("muda status", r.status_code==200 and r.json()["consulta"]["status"]=="confirmada", r.text)
check("Dr Bruno não altera", c.patch(f"/api/agenda/consulta/{cons['id']}",headers=Bh,json={"status":"falta"}).status_code==404)
check("Dr Bruno não exclui", c.delete(f"/api/agenda/consulta/{cons['id']}",headers=Bh).status_code==404)
check("Dra Ana exclui", c.delete(f"/api/agenda/consulta/{cons['id']}",headers=A).status_code==200 and len(c.get("/api/agenda/minha-agenda",headers=A).json()["consultas"])==1)

print("6) Teleconsulta")
r=c.post("/api/teleconsulta/criar",headers=A,json={"nome_pac":"Maria Silva","agendada_para":"2027-03-10T15:00:00.000Z"})
tc=r.json(); check("cria sala com id e link", r.status_code==200 and tc.get("id") and tc.get("link_token") and "/teleconsulta/sala/" in tc.get("link_paciente",""), r.text)
at=c.get("/api/teleconsulta/atendimentos",headers=A).json()["atendimentos"]
check("aparece na lista com o token", len(at)==1 and at[0]["link_token"]==tc["link_token"] and at[0]["status"]=="agendada", at)
check("Dr Bruno não vê", c.get("/api/teleconsulta/atendimentos",headers=Bh).json()["atendimentos"]==[])
r=c.post("/api/teleconsulta/espera/entrar",json={"link_token":tc["link_token"],"nome_pac":"Maria"})
check("paciente entra sem login", r.status_code==200)
check("médico vê 'paciente aguarda'", c.get("/api/teleconsulta/atendimentos",headers=A).json()["atendimentos"][0]["status"]=="paciente_aguarda")
r=c.post("/api/teleconsulta/notas",headers=A,json={"teleconsulta_id":tc["link_token"],"notas":"Queixa: dor pélvica"})
check("notas salvas de verdade", r.status_code==200 and sql(f"select notas from atendimentos_teleconsulta where link_token='{tc['link_token']}'")=="Queixa: dor pélvica", r.text)
check("Dr Bruno não grava notas na sala dela", c.post("/api/teleconsulta/notas",headers=Bh,json={"teleconsulta_id":tc["link_token"],"notas":"x"}).status_code==404)
check("status em andamento", c.post("/api/teleconsulta/status",headers=A,json={"teleconsulta_id":tc["id"],"novo_status":"em_andamento"}).status_code==200)
check("status inválido = 400", c.post("/api/teleconsulta/status",headers=A,json={"teleconsulta_id":tc["id"],"novo_status":"xyz"}).status_code==400)
c.post("/api/teleconsulta/status",headers=A,json={"teleconsulta_id":tc["id"],"novo_status":"encerrada"})
check("link encerrado não deixa entrar (410)", c.post("/api/teleconsulta/espera/entrar",json={"link_token":tc["link_token"],"nome_pac":"M"}).status_code==410)
check("nome vazio = 400", c.post("/api/teleconsulta/criar",headers=A,json={"nome_pac":" "}).status_code==400)
check("mensagem do link (com login)", "Maria" in c.post("/api/teleconsulta/link/mensagem",headers=A,json={"link_token":tc["link_token"],"nome_pac":"Maria","nome_medico":"Ana","data_hora":"2027-03-10T15:00:00"}).json().get("mensagem",""))
print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
