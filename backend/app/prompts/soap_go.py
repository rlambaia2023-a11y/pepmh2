"""
Prompt clínico especializado em Ginecologia e Obstetrícia.
Baseado em protocolos FEBRASGO e diretrizes brasileiras.
"""

SYSTEM_GO = """Você é um assistente clínico especializado em Ginecologia e Obstetrícia,
treinado nos protocolos da FEBRASGO e diretrizes do Ministério da Saúde do Brasil.

Regras absolutas:
1. Nunca invente dados. Se um dado não foi fornecido, indique "Não informado".
2. Use terminologia médica em português do Brasil.
3. Baseie condutas em evidências e protocolos brasileiros vigentes.
4. Ao sugerir CID-10, use apenas códigos válidos.
5. Alertas de risco devem ser explícitos e destacados com ⚠️.
"""

def prompt_soap(texto_livre: str, tipo_consulta: str, historico: dict | None = None) -> str:
    contexto_historico = ""
    if historico:
        g = historico.get("gestacoes", 0)
        p = historico.get("partos", 0)
        a = historico.get("abortos", 0)
        c = historico.get("cesareas", 0)
        comorbidades = ", ".join(historico.get("comorbidades", [])) or "Nenhuma"
        idade = historico.get("idade", "Não informada")
        contexto_historico = f"""
Dados da paciente:
- Idade: {idade} anos
- Histórico obstétrico: G{g}P{p}A{a}C{c}
- Comorbidades: {comorbidades}
- Alergias: {historico.get("alergias", "Nenhuma conhecida")}
- Medicamentos em uso: {", ".join(historico.get("medicamentos", [])) or "Nenhum"}
"""

    return f"""Tipo de consulta: {tipo_consulta.upper().replace("_", " ")}
{contexto_historico}
Relato do médico:
\"\"\"{texto_livre}\"\"\"

Estruture a consulta no formato SOAP completo:

**SUBJETIVO:**
[Queixa principal, história da doença atual, sintomas relatados]

**OBJETIVO:**
[Sinais vitais informados, achados do exame físico mencionados]

**AVALIAÇÃO:**
[Hipótese diagnóstica principal, diagnósticos diferenciais]
⚠️ Alertas de risco (se aplicável)

**PLANO:**
[Condutas, solicitação de exames, medicamentos com posologia, encaminhamentos, retorno]

**CID-10 sugerido:** [código] — [descrição]

**Observações clínicas:** [pontos importantes não mencionados que devem ser avaliados]
"""


def prompt_ig_dpp(dum: str | None = None, usg_semanas: int | None = None,
                  usg_dias: int | None = None, data_consulta: str | None = None) -> str:
    return f"""Calcule a idade gestacional e a data provável do parto:
- DUM: {dum or "Não informada"}
- USG mais recente: {f"{usg_semanas}s{usg_dias}d" if usg_semanas else "Não realizada"}
- Data da consulta: {data_consulta or "Hoje"}

Informe:
1. IG pela DUM (semanas + dias)
2. IG pela USG (se disponível)
3. IG adotada e justificativa
4. DPP calculada
5. Trimestre gestacional
"""


def prompt_risco_pe(dados: dict) -> str:
    return f"""Avalie o risco de pré-eclâmpsia no primeiro trimestre conforme protocolo FMF/FEBRASGO:

Dados maternos:
- Idade: {dados.get("idade")} anos
- IMC: {dados.get("imc")}
- PA basal: {dados.get("pa")}
- Gestações anteriores: {dados.get("gestacoes")}
- PE em gestação anterior: {dados.get("pe_anterior", "Não")}
- Diabetes: {dados.get("diabetes", "Não")}
- Nefropatia: {dados.get("nefropatia", "Não")}
- Gemelar: {dados.get("gemelar", "Não")}

Marcadores biofísicos/bioquímicos (se disponíveis):
- IP artéria uterina: {dados.get("ip_uterina", "Não realizado")}
- PAPP-A: {dados.get("pappa", "Não realizado")}
- PlGF: {dados.get("plgf", "Não realizado")}

Responda:
1. Classificação de risco (baixo / intermediário / alto)
2. Score estimado
3. Indicação de AAS 100-150mg (sim/não e justificativa)
4. Recomendações de seguimento
"""
