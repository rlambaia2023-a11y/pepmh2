# pepmh2 (APROVA_TEGO) — instruções para o Claude Code

Sistema de preparação para o TEGO (ginecologia e obstetrícia), com mentoria e módulos clínicos. Dono: Harrison Costa.
Nome do produto: **APROVA_TEGO**, slogan "Use seu tempo a seu favor" (por pouco tempo foi TEGO AprovaIA; antes, MENTORIA_TEGO). Domínio, projetos na Vercel/Railway e tabelas seguem com os nomes antigos.
Não é o MHPEP nem o pepmh: são outros sistemas, com outros repositórios.

## Regras permanentes

- Comunicação e interface sempre em português (pt-BR), tom natural.
- **IA do produto: só Gemini**, nunca OpenAI. Claude Code é ferramenta de desenvolvimento, não IA do produto.
- Não pedir nem colar senha, chave, token ou código no chat. Segredos ficam nas variáveis do serviço e no cofre.
- Não gastar, não criar nova exposição pública, não parar nem apagar serviço em produção sem aprovação explícita do Harrison.
- Dado de saúde: nada de aluno ou paciente real em teste. Só dado fictício claramente marcado, de preferência fora de produção.
- Aluno e mentor não veem nada clínico. A permissão é no servidor (`require_clinico` em `api/auth.py`: só `admin` e `professor`), não só escondendo botão na tela. Rota clínica nova usa essa trava; `tests/e2e_pacientes.py` confere todas.
- Uma tarefa por sessão: plano curto, implementar, testar com números reais, mostrar as telas e aguardar aprovação para publicar.
- Commit pequeno e descritivo em português ao fim de cada tarefa aprovada. **Push só com aprovação explícita do Harrison: push na main publica sozinho.**
- Se algo falhar duas vezes do mesmo jeito, pare e relate o erro.

## Marca (logo oficial aprovada pelo Harrison em 19/12/2026)

Não redesenhar nem gerar outra logo. Originais em `frontend/public/assets/`; na tela, usar os componentes de `components/Marca.tsx`, que só recortam a margem do PNG.

| Arquivo | Onde é usado |
|---|---|
| `logo-aprova-tego-fundo-branco.png` | `LogoBranca`: cartão de login. Já traz nome e slogan, não repetir em texto |
| `logo-aprova-tego-fundo-magenta.png` | `LogoMagenta`: rodapé do login e da sala de teleconsulta (`Rodape.tsx`) e "Sobre" em Meus dados |
| `icone-aprova-tego-magenta.png` | `MarcaIcone`: topo, ao lado do nome. Origem de `app/favicon.ico`, `app/icon.png`, `app/apple-icon.png` e `public/icons/aprova-tego-{192,512,maskable-512}.png` (manifest) |

Cores: magenta `#C73B82`, gradiente `#C3397F` a `#8E1C5C`, slate `#1E293B`, secundário `#94A3B8`.
`/assets/` e `/icons/` são públicos no `middleware.ts`: sem isso a logo não abre no login. O service worker guarda `/icons/` sem revalidar: ícone novo, nome de arquivo novo.

**Termo na tela: ALUNO, nunca "paciente"** (é um sistema de ensino). Só o texto visível mudou: rota `/pacientes`, tabelas, campos da API, nomes no código e prompts clínicos da IA seguem com "paciente". A ficha de aluno (`pacientes_usuario`) não é a conta de usuário com perfil Aluno: são cadastros separados.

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

- Push na `main` publica sozinho: a Vercel em todo push (até só de `CLAUDE.md`); a Railway só quando algo em `backend/` muda (nos outros casos o deploy aparece como SKIPPED).
- Versão no ar: `GET /api/versao` ou o pé do menu. Saúde do backend: `/health`.
- O projeto Railway chamado `backend` é outro, sem código ligado. Não é este.
- Migrações: `backend/app/migrate.py` roda os SQL de `backend/app/models/` a cada subida. Arquivo novo entra em `SQL_FILES` e precisa ser idempotente. **Erro de migração só vira aviso no log e o sistema sobe assim mesmo**: confira o log depois de publicar.
- Backup do banco inteiro todo dia às 3h, por e-mail (e no Google Drive, se conectado).
- Os e-mails seguem apontando para `pepmh2.vercel.app` (`FRONTEND_URL`) até o domínio novo estar todo testado.
- Testes: `backend/tests/e2e_*.py`, contra backend local com Postgres descartável (`tests/run_fake_email.py` sobe um que grava os e-mails em arquivo). Nunca contra produção. Em banco vazio, `e2e_meet2.py` falha 1 de 8: espera a sala principal já com link do Meet. Tela: `npm test`.

## Módulos

| Tela | Backend | Tabela em uso |
|---|---|---|
| `/` Início | `api/ia.py` (`/painel`), `api/agenda.py` | — |
| `/pacientes` | `api/pacientes.py` | `pacientes_usuario` |
| `/prontuario` | `api/prontuario.py`, `api/ia.py` | `prontuarios_usuario` |
| `/pre-natal` | `api/prenatal.py` | `consultas_prenatal_usuario`, `exames_prenatal_usuario` |
| `/agenda` | `api/agenda.py` | `agenda_usuario` |
| `/teleconsulta` | `api/teleconsulta.py` | `atendimentos_teleconsulta` |
| `/tego` | `api/tego.py`, `api/simulado.py`, `api/cronograma.py` | `tego_*_v2`, `tego_questoes`, `cronogramas` |
| `/mentoria`, `/historico` | `api/mentoria.py`, `video.py`, `historico.py`, `turmas.py` | `aulas_mentoria`, `salas_mentoria`, `turmas` |
| `/pergunte-ia` (docentes) | `api/pergunte_ia.py` | `pergunte_ia` |
| `/admin` | `api/admin.py` | `usuarios` |
| `/meus-dados` (todo perfil) | `api/meus_dados.py` | `usuarios`, `webauthn_credentials`, `email_codigos` |

As telas chamam `/api/...` no Next, que repassa ao backend por `frontend/src/lib/proxy.ts`.

**Aluno (no código, "paciente"):** a ficha fica em `pacientes_usuario` e cada profissional só vê as próprias (nem o admin vê as dos outros). Prontuário, Agenda, Pré-natal e Teleconsulta gravam `paciente_id` (opcional) junto com `paciente_nome`; use `services/pacientes.py:resolver_paciente`, que confere o dono da ficha. Na tela, o seletor é `components/pacientes/PacienteBusca.tsx`. Ficha não se apaga: arquiva.
**Tabelas antigas sem uso:** `pacientes`, `prontuarios`, `gestacoes`, `consultas_prenatal`, `exames_prenatal`, `ultrassonografias`, `rastreamento_pe` e afins dependem de `medicos` (modelo Supabase antigo). `gestacoes_usuario` existe no modelo atual, mas nenhum código a usa.

**Datas:** na tela, sempre dd/mm/aaaa, 24h e horário de Brasília; na API e no banco, sempre ISO. Tela usa `lib/datas.ts` e `components/CampoData.tsx` (`CampoData`, `CampoHora`), nunca `<input type="date">` nem `toLocaleString`; backend usa `services/datas.py` (`hoje_br`), nunca `date.today()`. `npm test` em `frontend/` confere.
**Agenda:** horário no passado ou ocupado (agenda ou teleconsulta da mesma profissional) responde 409 com o aviso; `confirmar: true` grava mesmo assim.

**Carregar dados na tela:** `useDados(url)` de `lib/dados.ts`, não `useEffect` + `apiGet`. Reaproveita por 30 s ao trocar de tela, só na memória da aba e só para o login atual; qualquer gravação por `apiPost`/`apiPatch`/`apiDelete` esvazia tudo. Gravação com `fetch` direto não esvazia: use as funções de `lib/tego-api.ts`.
**Espera e formulário:** enquanto carrega, `components/Esqueleto.tsx`, nunca "Carregando...". Todo campo tem rótulo visível (`components/Campo.tsx` ou `<label>`); o placeholder é só exemplo. Agenda e Pré-natal sem paciente mostram `components/pacientes/PrimeiraPaciente.tsx`.
**Menu:** "Sair", contato e versão ficam só no menu (`components/Shell.tsx`); créditos completos em Meus dados. Fundo rosa é só da tela atual: passar o mouse muda a cor do texto, não o fundo.

**Login:** e-mail e senha (bcrypt), JWT de 24 h, bloqueio de 15 min após 8 erros. Cadastro público: código por e-mail (15 min) → pendente → aprovação no Admin. O perfil é relido do banco a cada chamada. O token leva uma marca da senha (`sv`): trocar a senha, pela pessoa ou pelo Admin, encerra as sessões abertas; criar token só por `token_de`.
**Perfis no banco:** `admin`, `professor`, `mentor`, `aluno`. Na tela, `professor` aparece como **Profissional**.
**Face ID:** ativa e desativa em Meus dados (também é oferecido após o login com senha); vale apenas no endereço em que foi ativado. Código da tela em `lib/biometria.ts`. Não mude `WEBAUTHN_RP_ID`.
**Conta Master** (`MASTER_EMAIL`): protegida no servidor contra exclusão, rebaixamento e troca de e-mail.
**Travas do Admin:** ninguém desativa, rebaixa ou exclui a si mesmo, nem o último admin ativo. `_proteger_admin` roda na mesma transação da alteração. Ação que apaga ou tira acesso usa `components/ConfirmarModal.tsx`, com o nome da pessoa, nunca `confirm()`. Listas de pessoas usam `lib/listas.ts` e `components/Paginacao.tsx`.
**Troca de e-mail** em Meus dados: pede a senha e um código enviado ao endereço novo; o código só vale para aquele endereço.

Nomes internos antigos (tabelas `*_mentoria`, salas `MentoriaTEGO-*`) ficaram de propósito: não renomear.

## Problemas conhecidos (19/12/2026)

1. "Esqueci minha senha" só mostra "Função em breve": quem esqueceu depende do admin.
2. Não há registro das ações do admin (só o log do servidor).
3. Excluir um usuário apaga em cascata as fichas de paciente e os prontuários dele.
4. O backup diário por e-mail leva o banco inteiro: decidir como proteger antes de ter paciente real.

## Fase 1: concluída em 19/12/2026

- **(a) Cadastro de paciente, bloqueio clínico e IA só com Gemini.** Feita. Falta remover `ANTHROPIC_API_KEY` e `CLAUDE_MODEL` da Railway (o código não usa mais).
- **(b) Datas pt-BR + Exames do Pré-natal.** Feita. Exame exige ficha de paciente; `gestacoes_usuario` segue sem uso.
- **(c) Meus dados + proteção do Admin.** Feita: tela `/meus-dados`, travas, confirmação com nome, busca, filtro e paginação, aviso de revisão no Prontuário + IA. Trocar a senha encerra as outras sessões. Ficaram de fora: registro das ações do admin e impedir exclusão de usuário com prontuário.
- **(d) Menu, carregamento e nome (na época, TEGO AprovaIA).** Feita: destaque único no menu, um só "Sair", rodapé enxuto, esqueleto, reaproveitamento de dados, rótulos visíveis, estados vazios com cadastro da primeira paciente, nome novo nas telas, e-mails, backup e app instalado.

Pendências conhecidas: criar teleconsulta não avisa horário passado ou ocupado.

## Fase 2 (não iniciada; uma sessão por item, ordem a definir com o Harrison)

- Linha do tempo do aluno.
- Cartão da gestante.
- Prescrição e atestado em PDF.
- Lembretes por WhatsApp.
- Teleconsulta ligada à agenda.
- Registro de auditoria (cobre o problema conhecido 2).
- TEGO: repetição espaçada nos flashcards e caderno de erros.

Decidido pelo Harrison em 19/12/2026: mentor não acessa o clínico; "Profissional" é o `professor` de hoje; aluno mantém o relato clínico de estudo (`api/relato.py`). O relato só tem API, sem tela: quando houver, avisar para não usar dado de paciente real.
