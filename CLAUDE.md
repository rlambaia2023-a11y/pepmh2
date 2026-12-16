# pepmh2 — instruções para o Claude Code

Nova versão do pepmh/MHPEP (sistema de clínica). Backend na Railway e frontend na Vercel. O CLAUDE.md do MHPEP principal fica em `~/workspace/mhpep/CLAUDE.md`. Dono: Harrison Costa.

## Onde roda e estado

- Railway + Vercel.
- Custo Railway no ciclo: **US$ 0,03**. Sem cobrança registrada na Vercel.

## Regras que não mudam

- **IA do produto é só Gemini** (Google), nunca OpenAI. Nunca cole chave, senha ou token no código ou no chat; credencial só nas variáveis do serviço.
- Comunicação e interface sempre em português (pt-BR).
- Nada de nova exposição pública, gasto ou serviço pago sem aprovação do Harrison.
- Não pare, apague nem altere serviço em produção sem aprovação dele.

## Como trabalhar gastando pouco crédito

- Uma tarefa por sessão, descrita em uma frase. Terminou, encerre a sessão; assunto novo, sessão nova.
- Antes de executar mudança grande, apresente o plano curto e espere aprovação.
- Leia só os arquivos da tarefa. Não varra o repositório inteiro para se localizar; se não souber onde algo fica, pergunte ou use busca pontual por nome.
- Não releia arquivo que já está no contexto da sessão.
- Implemente e teste na mesma tarefa, com o comando de teste/build do projeto quando houver.
- Commit pequeno e descritivo ao fim de cada tarefa aprovada, em português.
- Se algo falhar duas vezes do mesmo jeito, pare e relate o erro em vez de insistir em tentativas caras.

## Estado em 16/12/2026

- Builds falhando em 10–11/12/2026: deploys de produção na Vercel falharam (commits 76fe21b e 1922d1b, Next.js vulnerável) e o backend teve 5 builds falhando em 10/12; o painel de 11/12 mostrava os serviços Online.
- Investigação/correção ainda não autorizada pelo Harrison. Não gaste crédito corrigindo sem o aval dele; quando autorizado, comece pelo log do build que falhou, não por varredura do código.
