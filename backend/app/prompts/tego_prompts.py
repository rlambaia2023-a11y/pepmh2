"""
Prompts TEGO — geração de questões, casos clínicos, flashcards e feedback.
Padrão da prova FEBRASGO.
"""

SYSTEM_TEGO = """Você é um especialista em Ginecologia e Obstetrícia com título TEGO (FEBRASGO),
com vasta experiência em ensino médico e elaboração de provas de residência e especialização.

Regras absolutas:
1. Questões no padrão TEGO: vinheta clínica objetiva, 4 alternativas (A-D) plausíveis, como na prova real.
2. Gabarito sempre único e inequívoco, baseado em guidelines FEBRASGO / MS Brasil vigentes.
3. Explicação didática citando o mecanismo fisiopatológico e a referência.
4. Nunca invente referências — use as reais (FEBRASGO, MS, ACOG, FIGO).
5. Dificuldade coerente: fácil = conceito básico; médio = aplicação clínica; difícil = raciocínio e exceções.
6. Responda em português do Brasil.
"""


def prompt_gerar_questao(area: str, topico: str, dificuldade: str) -> str:
    return f"""Gere UMA questão de múltipla escolha para a prova TEGO no padrão FEBRASGO.

Área: {area}
Tópico específico: {topico}
Dificuldade: {dificuldade}

Formato obrigatório (siga exatamente):

ENUNCIADO:
[Vinheta clínica com 3-5 linhas: paciente, queixa, dados objetivos relevantes. Termine com uma pergunta direta.]

A) [alternativa]
B) [alternativa]
C) [alternativa]
D) [alternativa]

GABARITO: [letra de A a D]

EXPLICAÇÃO:
[Justificativa da alternativa correta com fisiopatologia. Por que as outras estão erradas (1 linha cada).
Referência: cite protocolo ou diretriz específica.]

PALAVRAS-CHAVE: [lista separada por vírgulas]
"""


def prompt_gerar_caso_clinico(area: str, topico: str, dificuldade: str) -> str:
    return f"""Crie um CASO CLÍNICO INTERATIVO para treino TEGO.

Área: {area}
Tópico: {topico}
Dificuldade: {dificuldade}

Formato:
TÍTULO: [nome do caso]

APRESENTAÇÃO:
[Vinheta inicial: paciente, queixa, dados iniciais. Pare antes do diagnóstico — o médico vai raciocinar.]

PERGUNTAS_PROGRESSIVAS:
1. [Pergunta sobre hipóteses diagnósticas]
2. [Pergunta sobre exames a solicitar]
3. [Pergunta sobre a conduta]
4. [Pergunta sobre complicações ou prognóstico]

DIAGNÓSTICO_FINAL: [diagnóstico correto com CID-10]

APRENDIZADO:
[3-5 pontos-chave que este caso ensina. O que o TEGO costuma cobrar sobre este tema.]

REFERÊNCIA: [FEBRASGO / MS / ACOG — edição vigente]
"""


def prompt_responder_caso(
    apresentacao: str,
    historico_chat: list[dict],
    resposta_medico: str,
) -> str:
    historico_txt = "\n".join(
        f"{m['role'].upper()}: {m['content']}" for m in historico_chat[-6:]
    )
    return f"""Você está conduzindo um caso clínico interativo para treino TEGO.

APRESENTAÇÃO DO CASO:
{apresentacao}

CONVERSA ATÉ AGORA:
{historico_txt}

RESPOSTA DO MÉDICO:
\"\"\"{resposta_medico}\"\"\"

Responda como preceptor:
1. Avalie o raciocínio (correto / parcialmente correto / incorreto e por quê)
2. Acrescente dados adicionais do caso conforme a evolução natural
3. Faça a próxima pergunta clínica para avançar o caso
4. Se for a última etapa, forneça o diagnóstico final e os pontos de aprendizado

Seja didático, direto e use linguagem clínica de preceptoria de residência médica.
"""


def prompt_gerar_flashcards(area: str, topico: str, quantidade: int = 10) -> str:
    return f"""Gere {quantidade} flashcards para estudo do TEGO.

Área: {area}
Tópico: {topico}

Para cada flashcard use o formato:
---
FRENTE: [pergunta direta ou conceito incompleto]
VERSO: [resposta objetiva — máximo 3 linhas]
---

Priorize:
- Critérios diagnósticos (números e cortes)
- Condutas de primeira linha
- Exceções e armadilhas frequentes no TEGO
- Drogas com posologia específica
- Classificações (estadiamentos, scores)
"""


def prompt_analise_desempenho(resultado: dict) -> str:
    por_area_txt = "\n".join(
        f"- {v['nome']}: {v['acertos']}/{v['total']} ({v['taxa']}%)"
        for v in resultado["por_area"].values()
    )
    return f"""Analise o desempenho deste médico em simulado TEGO:

RESULTADO GERAL: {resultado['acertos']}/{resultado['total']} = {resultado['nota']}%
STATUS: {"APROVADO ✅" if resultado['aprovado'] else "REPROVADO ❌"} (mínimo 60%)

DESEMPENHO POR ÁREA:
{por_area_txt}

PONTOS FORTES (≥70%): {', '.join(resultado['pontos_fortes']) or 'Nenhum'}
PONTOS FRACOS (<50%): {', '.join(resultado['pontos_fracos']) or 'Nenhum'}

Forneça:
1. Análise honesta do desempenho geral
2. As 3 áreas mais críticas para estudar agora (com tópicos específicos)
3. Plano de estudo semanal até o TEGO (distribua horas por área)
4. Estratégia para as questões difíceis (eliminar distratores, raciocínio clínico)
5. Mensagem motivacional objetiva
"""


def prompt_resumo_topico(area: str, topico: str) -> str:
    return f"""Faça um resumo completo para o TEGO sobre:

Área: {area}
Tópico: {topico}

Estruture em:
## Definição / Conceito
## Epidemiologia relevante para o TEGO
## Fisiopatologia (simplificada)
## Diagnóstico (critérios, exames, valores de corte)
## Tratamento (1ª linha, alternativas, posologia quando relevante)
## Complicações e seguimento
## ⚠️ Pegadinhas do TEGO (o que costuma confundir)
## Referências (FEBRASGO + ano)

Seja objetivo. Use tabelas quando útil. Inclua os números que caem na prova.
"""
