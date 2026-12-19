# Datas (dd/mm sem inversão, virada de mês e de ano, dia de Brasília) e avisos da agenda. Só dados fictícios.
# Backend em BASE_URL (padrão http://localhost:8077), banco de teste, MASTER_EMAIL=admin@teste.com e MASTER_SENHA=Admin123.
import os, pathlib, sys
from datetime import date, datetime, timedelta, timezone
import httpx
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import app.services.datas as datas
from app.services.agenda import gerar_mensagem_lembrete
from app.services.prenatal import calcular_ig_dum, calcular_ig_usg

c = httpx.Client(base_url=os.getenv("BASE_URL", "http://localhost:8077"), timeout=60)
ok = fail = 0
BR = timezone(timedelta(hours=-3))


def check(n, cond, extra=""):
    global ok, fail
    if cond: ok += 1; print("  ✔", n)
    else: fail += 1; print("  ✘", n, str(extra)[:300])


def login(e, s="Senha123"):
    return {"Authorization": "Bearer " + c.post("/api/auth/login", json={"email": e, "senha": s}).json()["access_token"]}


adm = login("admin@teste.com", "Admin123")
for n, e in [("Prof Datas TESTE", "datas@teste.com"), ("Prof Vizinha TESTE", "vizinha@teste.com")]:
    c.post("/api/admin/usuarios", headers=adm, json={"nome": n, "email": e, "senha": "Senha123", "role": "professor"})
A, B = login("datas@teste.com"), login("vizinha@teste.com")

print("1) 05/12/2026 é 5 de dezembro")


def ig(h=A, **k): return c.post("/api/prenatal/ig-dpp", headers=h, json=k).json()["ig_adotada"]


r = ig(dum="2026-12-05", data_consulta="2026-12-19")
check("DUM 05/12/2026, consulta 19/12/2026 = 2s0d, DPP 11/09/2027", (r["semanas"], r["dias"], r["dpp"]) == (2, 0, "2027-09-11"), r)
r = ig(dum="2026-11-28", data_consulta="2026-12-05")
check("virada de mês: 28/11 a 05/12 = 1s0d", (r["semanas"], r["dias"]) == (1, 0), r)
r = ig(dum="2026-12-05", data_consulta="2027-01-05")
check("virada de ano: 05/12/2026 a 05/01/2027 = 4s3d", (r["semanas"], r["dias"]) == (4, 3), r)
r = ig(dum="2028-02-01", data_consulta="2028-03-01")
check("ano bissexto: 01/02 a 01/03/2028 = 4s1d", (r["semanas"], r["dias"]) == (4, 1), r)
r = ig(usg_semanas=12, usg_dias=0, data_usg="2026-12-05", data_consulta="2027-01-02")
check("USG 12s em 05/12/2026 = 16s0d em 02/01/2027", (r["semanas"], r["dias"], r["dpp"]) == (16, 0, "2027-06-19"), r)
check("data em dd/mm/aaaa na API é recusada, não adivinhada", c.post("/api/prenatal/ig-dpp", headers=A, json={"dum": "05/12/2026"}).status_code == 400)

print("2) O dia é o de Brasília, não o do servidor (UTC)")


class Relogio(datetime):
    @classmethod
    def now(cls, tz=None): return datetime(2026, 12, 6, 1, 30, tzinfo=timezone.utc).astimezone(tz)   # 22h30 de 05/12 em Brasília


datas.datetime = Relogio
check("22h30 de 05/12 ainda é 05/12", datas.hoje_br() == date(2026, 12, 5), datas.hoje_br())
i = calcular_ig_dum(date(2026, 11, 28)); check("IG por DUM às 22h30 não ganha um dia", (i.semanas, i.dias) == (1, 0), i)
i = calcular_ig_usg(12, 0, date(2026, 11, 28)); check("IG por USG às 22h30 não ganha um dia", (i.semanas, i.dias) == (13, 0), i)
datas.datetime = datetime
m = gerar_mensagem_lembrete("Fictícia", "Teste", datas.ler_instante("2026-12-06T01:30:00Z"), "retorno")
check("lembrete: 05/12/2026 às 22:30 (Brasília)", "05/12/2026 às 22:30" in m, m)
check("hora sem fuso vale como Brasília", datas.ler_instante("2026-12-05T14:00").astimezone(timezone.utc).hour == 17)

print("3) Agenda: passado e horário ocupado")
amanha = datetime.now(BR).date() + timedelta(days=1)


def em(h, m=0, dia=amanha): return datetime(dia.year, dia.month, dia.day, h, m, tzinfo=BR).isoformat()


def marca(h=A, **k): return c.post("/api/agenda/consulta", headers=h, json={"paciente": "Fictícia TESTE", "tipo": "ginecologica", "duracao_min": 30, **k})


r = marca(data_hora=em(9, dia=amanha - timedelta(days=2)))
check("passado avisa (409) com data em português", r.status_code == 409 and (amanha - timedelta(days=2)).strftime("%d/%m/%Y") + " às 09:00" in r.json()["detail"], r.text)
check("passado confirmado grava", marca(data_hora=em(9, dia=amanha - timedelta(days=2)), confirmar=True).status_code == 200)
r1 = marca(data_hora=em(14)); cid = r1.json().get("id"); check("horário livre grava direto", r1.status_code == 200, r1.text)
r = marca(data_hora=em(14, 15)); check("sobreposição avisa com nome e horário", r.status_code == 409 and "Fictícia TESTE" in r.json()["detail"] and "das 14:00 às 14:30" in r.json()["detail"], r.text)
check("começa antes e invade: avisa", marca(data_hora=em(13, 45)).status_code == 409)
check("encostado antes (13:30–14:00) é livre", marca(data_hora=em(13, 30)).status_code == 200)
check("encostado depois (14:30) é livre", (r := marca(data_hora=em(14, 30))).status_code == 200, r.text)
check("outra profissional no mesmo horário é livre", marca(B, data_hora=em(14)).status_code == 200)
check("encaixe confirmado grava", marca(data_hora=em(14, 15), confirmar=True).status_code == 200)
c.post("/api/teleconsulta/criar", headers=A, json={"nome_pac": "Fictícia Vídeo", "agendada_para": em(16)})
r = marca(data_hora=em(16, 10)); check("teleconsulta também ocupa", r.status_code == 409 and "Fictícia Vídeo" in r.json()["detail"], r.text)


def muda(i, **k): return c.patch(f"/api/agenda/consulta/{i}", headers=A, json=k)


check("editar status não avisa do próprio horário", muda(cid, status="confirmada", data_hora=em(14), duracao_min=30).status_code == 200)
check("mover para horário ocupado avisa", muda(cid, data_hora=em(16)).status_code == 409)
check("mover para o passado avisa", muda(cid, data_hora=em(9, dia=amanha - timedelta(days=3))).status_code == 409)
livre = marca(data_hora=em(18)).json()["id"]
check("cancelar não avisa", muda(livre, status="cancelada_paciente").status_code == 200)
check("cancelada libera o horário", marca(data_hora=em(18)).status_code == 200)
check("reativar por cima avisa", muda(livre, status="agendada").status_code == 409)
velha = [x for x in c.get("/api/agenda/minha-agenda", headers=A).json()["consultas"] if x["data_hora"] < datetime.now(timezone.utc).isoformat()][0]
check("marcar consulta passada como realizada não avisa", muda(velha["id"], status="realizada", data_hora=velha["data_hora"], duracao_min=30).status_code == 200)
check("consulta de outra profissional = 404", c.patch(f"/api/agenda/consulta/{cid}", headers=B, json={"data_hora": em(20)}).status_code == 404)
check("id malformado = 404", muda("abc", status="falta").status_code == 404)

print(f"\nRESULTADO: {ok} ok, {fail} falhas"); sys.exit(1 if fail else 0)
