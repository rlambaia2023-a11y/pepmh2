-- MENTORIA_TEGO — v6: prontuário, agenda, teleconsulta e pré-natal gravando por usuário. Idempotente.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS prontuarios_usuario (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id    UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    paciente_nome TEXT,
    tipo          TEXT NOT NULL DEFAULT 'ginecologica',
    texto_livre   TEXT NOT NULL,
    historico     JSONB NOT NULL DEFAULT '{}',
    soap          TEXT,
    ia_fonte      TEXT,
    pa_sistolica  INT,
    pa_diastolica INT,
    fc            INT,
    peso_kg       NUMERIC(5,2),
    spo2          INT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pront_usr_data ON prontuarios_usuario(usuario_id, created_at DESC);

ALTER TABLE agenda_usuario ADD COLUMN IF NOT EXISTS motivo      TEXT;
ALTER TABLE agenda_usuario ADD COLUMN IF NOT EXISTS ig_prevista TEXT;

ALTER TABLE atendimentos_teleconsulta ADD COLUMN IF NOT EXISTS link_token TEXT;
ALTER TABLE atendimentos_teleconsulta ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMPTZ DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_tc_link_token ON atendimentos_teleconsulta(link_token);

ALTER TABLE consultas_prenatal_usuario ADD COLUMN IF NOT EXISTS paciente_nome TEXT;
