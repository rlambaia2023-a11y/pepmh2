-- ════════════════════════════════════════════════════════════════════════════
-- MENTORIA_TEGO — v4: simulado completo (120 questões), cronograma semanal e turmas
-- Idempotente. Não remove nada existente.
-- ════════════════════════════════════════════════════════════════════════════
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Simulado completo no formato da prova (2 blocos de 60 com cronômetro) ───
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS bloco_atual       SMALLINT DEFAULT 0;
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS minutos_por_bloco INT DEFAULT 120;
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS bloco1_inicio     TIMESTAMPTZ;
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS bloco1_fim        TIMESTAMPTZ;
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS bloco2_inicio     TIMESTAMPTZ;
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS bloco2_fim        TIMESTAMPTZ;
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS preparo           JSONB DEFAULT '{}';
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS nota_ginecologia  NUMERIC(5,2);
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS nota_obstetricia  NUMERIC(5,2);
ALTER TABLE tego_simulados_v2 ADD COLUMN IF NOT EXISTS atualizado_em     TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS tego_simulado_itens (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    simulado_id   UUID NOT NULL REFERENCES tego_simulados_v2(id) ON DELETE CASCADE,
    ordem         INT NOT NULL,                 -- 1..120
    bloco         SMALLINT NOT NULL,            -- 1 = Ginecologia, 2 = Obstetrícia
    questao_id    UUID NOT NULL REFERENCES tego_questoes(id),
    area_id       SMALLINT,
    resposta      CHAR(1),
    marcada       BOOLEAN NOT NULL DEFAULT FALSE,
    respondida_em TIMESTAMPTZ,
    UNIQUE (simulado_id, ordem)
);
CREATE INDEX IF NOT EXISTS idx_sim_itens_simulado ON tego_simulado_itens(simulado_id, bloco, ordem);
CREATE INDEX IF NOT EXISTS idx_questoes_area_alt  ON tego_questoes(area_id) WHERE alternativa_e IS NULL;

-- ── Cronograma de estudos semanal ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cronogramas (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id    UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    semana_inicio DATE NOT NULL,                -- segunda-feira
    config        JSONB NOT NULL DEFAULT '{}',
    plano         JSONB NOT NULL DEFAULT '[]',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (usuario_id, semana_inicio)
);

-- ── Turmas com código de convite ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS turmas (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome        TEXT NOT NULL,
    codigo      TEXT NOT NULL UNIQUE,
    criada_por  UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    ativa       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS turma_membros (
    turma_id    UUID NOT NULL REFERENCES turmas(id) ON DELETE CASCADE,
    usuario_id  UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    papel       TEXT NOT NULL CHECK (papel IN ('aluno', 'docente')),
    entrou_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (turma_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS idx_turma_membros_usuario ON turma_membros(usuario_id);
