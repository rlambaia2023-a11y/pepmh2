-- ===================================================================
-- MIGRATION V2 — Isolamento completo por usuário (usuario_id)
-- Adapta todos os módulos para usar usuarios.id (sistema próprio)
-- em vez de medicos.id (sistema Supabase legado)
-- ===================================================================

-- Extensão necessária (idempotente)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─────────────────────────────────────────
-- 1. TEGO — progresso por usuário
-- ─────────────────────────────────────────

-- Simulados com usuario_id (substitui tego_simulados que usa medico_id)
CREATE TABLE IF NOT EXISTS tego_simulados_v2 (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    modo            TEXT DEFAULT 'aleatorio',
    areas_selecionadas SMALLINT[],
    total_questoes  INT DEFAULT 100,
    tempo_minutos   INT DEFAULT 180,
    dificuldade     TEXT DEFAULT 'medio',
    status          TEXT DEFAULT 'concluido',
    iniciado_em     TIMESTAMPTZ DEFAULT NOW(),
    concluido_em    TIMESTAMPTZ,
    total_respondidas INT DEFAULT 0,
    total_acertos   INT DEFAULT 0,
    nota_percentual NUMERIC(5,2),
    aprovado        BOOLEAN,
    analise_ia      TEXT,
    pontos_fortes   TEXT[],
    pontos_fracos   TEXT[],
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_simulados_v2_usuario ON tego_simulados_v2(usuario_id);

-- Respostas individuais por usuário
CREATE TABLE IF NOT EXISTS tego_respostas_v2 (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    simulado_id     UUID REFERENCES tego_simulados_v2(id) ON DELETE CASCADE,
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    questao_id      UUID,                        -- ref. para tego_questoes se existir
    area_id         SMALLINT,
    ordem           INT,
    resposta        CHAR(1),
    correta         BOOLEAN,
    tempo_segundos  INT,
    marcada_revisao BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_respostas_v2_usuario   ON tego_respostas_v2(usuario_id);
CREATE INDEX IF NOT EXISTS idx_respostas_v2_simulado  ON tego_respostas_v2(simulado_id);

-- Flashcards por usuário
CREATE TABLE IF NOT EXISTS tego_flashcards_v2 (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    area_id         SMALLINT,
    topico          TEXT,
    frente          TEXT NOT NULL,
    verso           TEXT NOT NULL,
    nivel           TEXT DEFAULT 'novo',         -- novo | aprendendo | revisao | dominado
    proxima_revisao DATE DEFAULT CURRENT_DATE,
    intervalo_dias  INT DEFAULT 1,
    facilidade      NUMERIC(4,2) DEFAULT 2.5,
    total_revisoes  INT DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_flashcards_v2_usuario ON tego_flashcards_v2(usuario_id, proxima_revisao);

-- ─────────────────────────────────────────
-- 2. RELATO CLÍNICO — por usuário
-- ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS relatos_clinicos (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    titulo          TEXT NOT NULL,
    -- Vinheta clínica estruturada
    apresentacao    TEXT NOT NULL,               -- apresentação do caso
    historia        TEXT,                        -- história clínica detalhada
    exame_fisico    TEXT,
    exames_comp     TEXT,                        -- exames complementares
    discussao       TEXT,
    diagnostico     TEXT,
    conduta         TEXT,
    conclusao       TEXT,
    -- Classificação
    area_id         SMALLINT,                    -- ref. área TEGO
    topico          TEXT,
    tags            TEXT[],
    -- Estado
    status          TEXT DEFAULT 'rascunho',     -- rascunho | publicado | arquivado
    -- IA
    soap_ia         TEXT,
    analise_ia      TEXT,
    -- Metadados
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_relatos_usuario ON relatos_clinicos(usuario_id);
CREATE INDEX IF NOT EXISTS idx_relatos_area    ON relatos_clinicos(area_id);

-- ─────────────────────────────────────────
-- 3. MENTORIA_TEGO — registro de aulas por usuário
-- ─────────────────────────────────────────

-- Aulas assistidas / agendadas pelo aluno
CREATE TABLE IF NOT EXISTS aulas_mentoria (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    sala_id         UUID REFERENCES salas_mentoria(id) ON DELETE SET NULL,
    professor_id    UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    titulo          TEXT NOT NULL,
    assunto         TEXT,                        -- tópico da aula
    descricao       TEXT,
    -- Datas
    data_aula       TIMESTAMPTZ NOT NULL,
    duracao_min     INT DEFAULT 60,
    -- Estado
    status          TEXT DEFAULT 'assistida',   -- agendada | assistida | perdida | cancelada
    -- Conteúdo
    anotacoes       TEXT,                       -- anotações do aluno
    arquivos_url    TEXT[],                     -- materiais/gravações
    avaliacao       INT,                        -- nota do aluno para a aula (1-5)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_aulas_usuario    ON aulas_mentoria(usuario_id);
CREATE INDEX IF NOT EXISTS idx_aulas_professor  ON aulas_mentoria(professor_id);
CREATE INDEX IF NOT EXISTS idx_aulas_data       ON aulas_mentoria(usuario_id, data_aula DESC);

-- Assuntos/tópicos da mentoria (banco de assuntos)
CREATE TABLE IF NOT EXISTS mentoria_assuntos (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    titulo          TEXT NOT NULL,
    descricao       TEXT,
    area_id         SMALLINT,
    ordem           INT DEFAULT 0,
    ativo           BOOLEAN DEFAULT TRUE,
    criado_por      UUID REFERENCES usuarios(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- 4. AGENDA — por usuário (sem medicos)
-- ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS agenda_usuario (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    titulo          TEXT NOT NULL,
    tipo            TEXT DEFAULT 'outro',
    -- mentoria | tego_simulado | prenatal | teleconsulta | consulta | aula | outro
    data_hora       TIMESTAMPTZ NOT NULL,
    duracao_min     INT DEFAULT 60,
    status          TEXT DEFAULT 'agendado',    -- agendado | realizado | cancelado | falta
    observacoes     TEXT,
    link_sala       TEXT,                       -- link Jitsi ou externo
    -- Dados clínicos (preenchidos ao realizar)
    paciente_nome   TEXT,
    soap_resumo     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agenda_usuario     ON agenda_usuario(usuario_id, data_hora);
CREATE INDEX IF NOT EXISTS idx_agenda_tipo        ON agenda_usuario(usuario_id, tipo);

-- ─────────────────────────────────────────
-- 5. TELECONSULTA — atendimentos por usuário
-- ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS atendimentos_teleconsulta (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    paciente_nome   TEXT NOT NULL,
    paciente_contato TEXT,
    data_hora       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    duracao_min     INT,
    motivo          TEXT,
    -- SOAP
    soap_subjetivo  TEXT,
    soap_objetivo   TEXT,
    soap_avaliacao  TEXT,
    soap_plano      TEXT,
    -- CID
    cid_confirmado  TEXT,
    -- Estado
    status          TEXT DEFAULT 'realizado',  -- agendado | em_andamento | realizado | cancelado
    notas           TEXT,
    link_sala       TEXT,
    -- LGPD
    consentimento_gravacao BOOLEAN DEFAULT FALSE,
    -- IA
    soap_gerado_ia  BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teleconsulta_usuario ON atendimentos_teleconsulta(usuario_id);
CREATE INDEX IF NOT EXISTS idx_teleconsulta_data    ON atendimentos_teleconsulta(usuario_id, data_hora DESC);

-- ─────────────────────────────────────────
-- 6. PRÉ-NATAL — vinculado a usuário
-- ─────────────────────────────────────────

-- Gestações com usuario_id (compatível com o sistema atual)
CREATE TABLE IF NOT EXISTS gestacoes_usuario (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    paciente_nome   TEXT NOT NULL,
    numero          INT NOT NULL DEFAULT 1,     -- G1, G2...
    status          TEXT NOT NULL DEFAULT 'em_curso',
    -- Datas base
    dum             DATE,
    dpp_adotada     DATE,
    ig_metodo       TEXT DEFAULT 'DUM',
    -- Risco
    risco_pe        TEXT,
    risco_prematuridade TEXT,
    -- Parto (preenchido ao final)
    data_parto      DATE,
    tipo_parto      TEXT,
    peso_rn_g       INT,
    apgar_1min      INT,
    apgar_5min      INT,
    observacoes     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestacoes_usr ON gestacoes_usuario(usuario_id);

-- Consultas pré-natal por usuário
CREATE TABLE IF NOT EXISTS consultas_prenatal_usuario (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    gestacao_id     UUID REFERENCES gestacoes_usuario(id) ON DELETE CASCADE,
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    data_consulta   TIMESTAMPTZ DEFAULT NOW(),
    ig_semanas      INT NOT NULL,
    ig_dias         INT NOT NULL DEFAULT 0,
    -- Vitais
    peso_kg         NUMERIC(5,2),
    pa_sistolica    INT,
    pa_diastolica   INT,
    fc              INT,
    altura_uterina_cm INT,
    bcf             INT,
    -- SOAP IA
    texto_livre     TEXT,
    soap_subjetivo  TEXT,
    soap_objetivo   TEXT,
    soap_avaliacao  TEXT,
    soap_plano      TEXT,
    alertas         JSONB DEFAULT '[]',
    cid_confirmado  TEXT DEFAULT 'Z34',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cpn_usuario  ON consultas_prenatal_usuario(usuario_id);
CREATE INDEX IF NOT EXISTS idx_cpn_gestacao ON consultas_prenatal_usuario(gestacao_id);
