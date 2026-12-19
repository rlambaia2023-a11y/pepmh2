"""
Prompts pré-natal especializados por trimestre — FEBRASGO / MS Brasil.
"""

SYSTEM_PRENATAL = """Você é um obstetra especialista em pré-natal de alto e baixo risco,
com formação baseada nos protocolos da FEBRASGO, Ministério da Saúde do Brasil e OMS.

Regras absolutas:
1. Use CID-10 correto (Z34.x para supervisão de gestação normal, O10-O16 para PE/hipertensão, etc.)
2. IG em semanas + dias (ex: 28s3d).
3. Alertas de risco em destaque com ⚠️.
4. Nunca prescinda de exame de vitalidade fetal quando houver risco.
5. Cite protocolo quando recomendar conduta específica.
6. Responda em português do Brasil.
"""


def prompt_consulta_prenatal(
    texto_livre: str,
    ig: str,
    trimestre: int,
    historico: dict,
    alertas: list[dict],
) -> str:
    alertas_txt = ""
    if alertas:
        alertas_txt = "\n\nALERTAS AUTOMÁTICOS DETECTADOS:\n" + "\n".join(
            f"- [{a['nivel']}] {a['mensagem']}: {a['conduta']}" for a in alertas
        )

    comorbidades = ", ".join(historico.get("comorbidades", [])) or "Nenhuma"
    return f"""CONSULTA PRÉ-NATAL — {trimestre}º TRIMESTRE
IG: {ig}

Dados da gestante:
- Idade: {historico.get("idade", "NI")} anos
- G{historico.get("gestacoes", 0)}P{historico.get("partos", 0)}A{historico.get("abortos", 0)}C{historico.get("cesareas", 0)}
- DUM: {historico.get("dum", "NI")} | DPP: {historico.get("dpp", "NI")}
- Comorbidades: {comorbidades}
- Medicamentos: {", ".join(historico.get("medicamentos", [])) or "Nenhum"}
- Alergias: {historico.get("alergias", "Nenhuma")}
- Risco: {historico.get("risco", "não classificado")}
{alertas_txt}

Relato do médico:
\"\"\"{texto_livre}\"\"\"

Estruture em SOAP obstétrico completo:

**SUBJETIVO:**
[Queixas, sintomas, movimentação fetal, contrações, perdas vaginais]

**OBJETIVO:**
[Vitais maternas, AU, BCF, apresentação, edema]

**AVALIAÇÃO:**
[Diagnóstico gestacional. Riscos identificados. CID-10]
⚠️ [Alertas se houver]

**PLANO:**
[Condutas imediatas. Exames solicitados. Medicamentos com posologia.
Próxima consulta. Orientações à gestante. Encaminhamentos.]

**CID-10:** [código] — [descrição]
"""


def prompt_ig_dpp_detalhado(
    dum: str | None,
    usg_semanas: int | None,
    usg_dias: int | None,
    data_usg: str | None,
    data_consulta: str,
) -> str:
    usg_info = (
        f"USG de {data_usg}: {usg_semanas}s{usg_dias}d"
        if usg_semanas else "Não disponível"
    )
    return f"""Calcule a idade gestacional com critério FEBRASGO (datas em dd/mm/aaaa):

DUM: {dum or "Não informada"}
USG mais recente: {usg_info}
Data da consulta: {data_consulta}

Informe:
1. IG pela DUM em {data_consulta}
2. IG pela USG em {data_consulta} (se disponível)
3. IG ADOTADA e justificativa (critério de concordância FEBRASGO)
4. DPP calculada pela IG adotada
5. Trimestre gestacional
6. Semanas até o termo (40s)
"""


def prompt_exames_trimestre(ig_semanas: int, historico: dict) -> str:
    trimestre = 1 if ig_semanas <= 13 else (2 if ig_semanas <= 27 else 3)
    risco = historico.get("risco", "baixo")
    return f"""Gestante com {ig_semanas} semanas ({trimestre}º trimestre), risco {risco}.
G{historico.get("gestacoes",0)}P{historico.get("partos",0)}A{historico.get("abortos",0)}
Comorbidades: {", ".join(historico.get("comorbidades",[])) or "Nenhuma"}

Liste os exames preconizados AGORA para esta IG conforme protocolo MS/FEBRASGO 2022:
1. Exames laboratoriais obrigatórios
2. Ultrassonografias indicadas
3. Rastreamentos específicos para a IG
4. Vacinas indicadas
5. Suplementações (ácido fólico, ferro, vitamina D, cálcio se indicado)
6. Condutas de rotina

Para cada item: nome do exame, quando solicitar, como interpretar o resultado.
"""


def prompt_interpretar_usg(dados_usg: dict, ig_atual: str) -> str:
    return f"""Interprete a ultrassonografia obstétrica abaixo para uma gestante com {ig_atual}:

Tipo: {dados_usg.get("tipo", "NI")}
Biometria fetal:
- BPD: {dados_usg.get("dbp")} mm | CA: {dados_usg.get("ca")} mm
- CF: {dados_usg.get("cf")} mm | CC: {dados_usg.get("cc")} mm
- Peso estimado: {dados_usg.get("peso_estimado")} g (Percentil {dados_usg.get("percentil_peso")})

Líquido amniótico: ILA {dados_usg.get("ila")} cm
Localização placentária: {dados_usg.get("localizacao_placenta")}
Colo uterino: {dados_usg.get("colo_mm")} mm

Doppler:
- IP umbilical: {dados_usg.get("ip_umbilical")}
- IP ACM: {dados_usg.get("ip_cerebral_medio")}
- IP uterinas: E={dados_usg.get("ip_uterina_esq")} / D={dados_usg.get("ip_uterina_dir")}
- Diástole zero/reversa umbilical: {dados_usg.get("diastole_zero_umbilical")}

Informe:
1. Interpretação de cada parâmetro (normal / alterado)
2. Adequação do crescimento fetal para a IG
3. Classificação do ILA
4. Achados de alerta ⚠️
5. Conduta recomendada
6. Urgência (ambulatorial / internação / urgência)
"""
