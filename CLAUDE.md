# pepmh2 (APROVA_TEGO) — instruções para o Claude Code

Sistema de preparação para o TEGO (ginecologia e obstetrícia), com mentoria e módulos clínicos. Dono: Harrison Costa.
Nome na tela hoje: **APROVA_TEGO**. Nome escolhido para o produto: **TEGO AprovaIA** (troca prevista na sessão (d) da Fase 1).
Não é o MHPEP nem o pepmh: são outros sistemas, com outros repositórios.

## Regras permanentes

- Comunicação e interface sempre em português (pt-BR), tom natural.
- **IA do produto: só Gemini**, nunca OpenAI. Claude Code é ferramenta de desenvolvimento, não IA do produto. (O código ainda descumpre isso: ver "Problemas conhecidos".)
- Não pedir nem colar senha, chave, token ou código no chat. Segredos ficam nas variáveis do serviço e no cofre.
- Não gastar, não criar nova exposição pública, não parar nem apagar serviço em produção sem aprovação explícita do Harrison.
- Dado de saúde: nada de paciente real em teste. Só dado fictício claramente marcado, de preferência fora de produção.
- Aluno não pode ver nada clínico. A permissão tem que ser no servidor, não só escondendo botão na tela.
- Uma tarefa por sessão: plano curto, implementar, testar com números reais, mostrar as telas e aguardar aprovação para publicar.
- Commit pequeno e descritivo em português ao fim de cada tarefa aprovada. **Push só com aprovação explícita do Harrison: push na main publica sozinho.**
- Se algo falhar duas vezes do mesmo jeito, pare e relate o erro.

## Como trabalhar gastando pouco crédito

- Leia só os arquivos da tarefa; use busca pontual por nome e não releia o que já está no contexto.
- Assunto novo, sessão nova.

## Onde roda (conferido em 19/12/2026)

| Parte | Onde |
|---|---|
| Código | GitHub `rlambaia2023-a11y/pepmh2`, branch `main` |
| Frontend (`frontend/`, Next.js 16 + React 19) | Vercel, projeto `pepmh2`: `aprovatego.com.br` (www redireciona) e `pepmh2.vercel.app` |
| Backend (`backend/`, FastAPI + asyncpg) | Railway, projeto `pepmh2`, serviço `backend`, região `iad` (EUA) |
| Banco | Railway, mesmo projeto, serviço `db-tego` (Postgres 18 com volume). Não usa Supabase, apesar dos restos no `.env.example` |
| E-mail | Brevo |

- Push na `main` publica Vercel e Railway sozinho, até quando só o `CLAUDE.md` muda (o commit b69d84c gerou deploy na Railway).
- Versão no ar: `GET /api/versao` ou o rodapé. Em 19/12/2026: `79314d3`. Saúde do backend: `/health`.
- O projeto Railway chamado `backend` é outro, sem código ligado. Não é este.
- Migrações: `backend/app/migrate.py` roda os SQL de `backend/app/models/` a cada subida. Arquivo novo entra em `SQL_FILES` e precisa ser idempotente. **Erro de migração só vira aviso no log e o sistema sobe assim mesmo**: confira o log depois de publicar.
- Backup do banco inteiro todo dia às 3h, por e-mail (e no Google Drive, se conectado).
- Os e-mails seguem apontando para `pepmh2.vercel.app` (`FRONTEND_URL`) até o domínio novo estar todo testado.
- Testes: `backend/tests/e2e_*.py`, contra backend local com Postgres descartável. Nunca contra produção.

## Módulos

| Tela | Backend | Tabela em uso |
|---|---|---|
| `/` Início | `api/ia.py` (`/painel`), `api/agenda.py` | — |
| `/prontuario` | `api/prontuario.py`, `api/ia.py` | `prontuarios_usuario` |
| `/pre-natal` | `api/prenatal.py` | `consultas_prenatal_usuario` |
| `/agenda` | `api/agenda.py` | `agenda_usuario` |
| `/teleconsulta` | `api/teleconsulta.py` | `atendimentos_teleconsulta` |
| `/tego` | `api/tego.py`, `api/simulado.py`, `api/cronograma.py` | `tego_*_v2`, `tego_questoes`, `cronogramas` |
| `/mentoria`, `/historico` | `api/mentoria.py`, `video.py`, `historico.py`, `turmas.py` | `aulas_mentoria`, `salas_mentoria`, `turmas` |
| `/pergunte-ia` (docentes) | `api/pergunte_ia.py` | `pergunte_ia` |
| `/admin` | `api/admin.py` | `usuarios` |

As telas chamam `/api/...` no Next, que repassa ao backend por `frontend/src/lib/proxy.ts`.

**Paciente:** não há cadastro. Prontuário, Agenda e Teleconsulta usam nome em texto livre (não são selects), e o formulário do Pré-natal nem pede o nome. Cada profissional só vê os próprios registros (`usuario_id`).
**Tabelas antigas sem uso:** `pacientes`, `prontuarios`, `gestacoes`, `consultas_prenatal`, `exames_prenatal`, `ultrassonografias`, `rastreamento_pe` e afins dependem de `medicos` (modelo Supabase antigo). `gestacoes_usuario` existe no modelo atual, mas nenhum código a usa.

**Login:** e-mail e senha (bcrypt), JWT de 24 h, bloqueio de 15 min após 8 erros. Cadastro público: código por e-mail (15 min) → pendente → aprovação no Admin. O perfil é relido do banco a cada chamada.
**Perfis no banco:** `admin`, `professor`, `mentor`, `aluno`. Não existe perfil "Profissional".
**Face ID:** só é oferecido logo após o login com senha e vale apenas no endereço em que foi ativado. Não mude `WEBAUTHN_RP_ID`.
**Conta Master** (`MASTER_EMAIL`): protegida no servidor contra exclusão, rebaixamento e troca de e-mail.

Nomes internos antigos (tabelas `*_mentoria`, salas `MentoriaTEGO-*`) ficaram de propósito: não renomear.

## Problemas conhecidos (19/12/2026, nada corrigido ainda)

1. **Aluno acessa os módulos clínicos.** Prontuário, pré-natal, agenda, teleconsulta e IA clínica só exigem login, sem checar perfil. Ele vê só o que ele mesmo gravar. Na agenda, `tipos`, `slots`, `retorno-prenatal`, `retornos-gestacao`, `lembrete/mensagem` e `semana` nem login exigem (não leem o banco).
2. **O produto chama o Claude** como reserva quando o Gemini falha: `services/medgemma.py` (toda a IA) e `api/pergunte_ia.py`, com `ANTHROPIC_API_KEY`. Houve chamadas reais em 12 e 13/12/2026.
3. **DPP aparece um dia antes** no cartão do topo do Pré-natal (`IgCard.tsx`: `new Date("AAAA-MM-DD")` vira 21h do dia anterior no Brasil). As calculadoras estão certas.
4. **IG pode sair um dia a mais entre 21h e meia-noite:** o backend usa `date.today()` (`prenatal.py`), sem fuso de Brasília.
5. Datas em formato americano: os `<input type="date">` e `datetime-local` seguem o idioma do navegador, não o `lang="pt-BR"`.
6. Consulta de pré-natal que falha ao gravar não avisa: o erro só vai para o log.
7. Não existe tela "Meus dados", embora o login a cite. "Esqueci minha senha" só mostra "Função em breve". Só o admin troca senha.
8. Trocar a senha não derruba sessões abertas (o token vale até 24 h).
9. Excluir um usuário apaga em cascata os prontuários dele.
10. O backup diário por e-mail leva o banco inteiro: decidir como proteger antes de ter paciente real.

## Plano da Fase 1 (uma sessão por item, nesta ordem)

- **(a) Cadastro de paciente.** Tabela nova `pacientes_usuario` e `paciente_id` opcional em prontuário, agenda, pré-natal, gestação e teleconsulta; tela `/pacientes`; seletor com busca. Bloqueio de aluno no servidor em todos os módulos clínicos. Proposta: tirar o Claude aqui, antes de haver paciente cadastrado.
- **(b) Datas pt-BR + Exames do Pré-natal.** Campo de data próprio em dd/mm/aaaa, correção da DPP e do fuso; usar `gestacoes_usuario` e criar `exames_prenatal_usuario`. Depende de (a).
- **(c) Meus dados + proteção do Admin.** Tela `/meus-dados` (nome, senha, aparelhos com Face ID), derrubar sessões ao trocar senha, registro das ações do admin, impedir exclusão de usuário com prontuário.
- **(d) Menu, carregamento e nome TEGO AprovaIA.** Menu por perfil, estados de carregamento, troca do nome nas telas, e-mails e app instalado.

Decisões pendentes do Harrison: mentor acessa o clínico? "Profissional" é o `professor` de hoje ou um perfil novo? Aluno mantém o "relato clínico" de estudo (`api/relato.py`)?
