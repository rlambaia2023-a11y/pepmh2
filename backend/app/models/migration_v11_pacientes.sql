-- APROVA_TEGO — v11: cadastro de paciente por profissional e vínculo com os módulos clínicos. Idempotente.
-- O nome digitado continua gravado em cada registro: registros antigos e sem cadastro seguem valendo.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS pacientes_usuario (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    nome            TEXT NOT NULL CHECK (length(trim(nome)) >= 2),
    data_nascimento DATE,
    cpf             TEXT CHECK (cpf ~ '^[0-9]{11}$'),
    telefone        TEXT,
    email           TEXT,
    gestacoes       INT CHECK (gestacoes BETWEEN 0 AND 30),
    partos          INT CHECK (partos    BETWEEN 0 AND 30),
    abortos         INT CHECK (abortos   BETWEEN 0 AND 30),
    cesareas        INT CHECK (cesareas  BETWEEN 0 AND 30),
    alergias        TEXT,
    comorbidades    TEXT,
    medicamentos    TEXT,
    observacoes     TEXT,
    ativo           BOOLEAN NOT NULL DEFAULT true,   -- false = arquivada; ficha clínica não se apaga
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pac_usr_nome ON pacientes_usuario(usuario_id, lower(nome));
-- Mesmo CPF duas vezes só é barrado dentro do cadastro do mesmo profissional
CREATE UNIQUE INDEX IF NOT EXISTS uq_pac_usr_cpf ON pacientes_usuario(usuario_id, cpf) WHERE cpf IS NOT NULL;

ALTER TABLE prontuarios_usuario        ADD COLUMN IF NOT EXISTS paciente_id UUID REFERENCES pacientes_usuario(id) ON DELETE SET NULL;
ALTER TABLE agenda_usuario             ADD COLUMN IF NOT EXISTS paciente_id UUID REFERENCES pacientes_usuario(id) ON DELETE SET NULL;
ALTER TABLE consultas_prenatal_usuario ADD COLUMN IF NOT EXISTS paciente_id UUID REFERENCES pacientes_usuario(id) ON DELETE SET NULL;
ALTER TABLE gestacoes_usuario          ADD COLUMN IF NOT EXISTS paciente_id UUID REFERENCES pacientes_usuario(id) ON DELETE SET NULL;
ALTER TABLE atendimentos_teleconsulta  ADD COLUMN IF NOT EXISTS paciente_id UUID REFERENCES pacientes_usuario(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pront_paciente     ON prontuarios_usuario(paciente_id);
CREATE INDEX IF NOT EXISTS idx_agenda_paciente    ON agenda_usuario(paciente_id);
CREATE INDEX IF NOT EXISTS idx_cpn_paciente       ON consultas_prenatal_usuario(paciente_id);
CREATE INDEX IF NOT EXISTS idx_gestacoes_usr_pac  ON gestacoes_usuario(paciente_id);
CREATE INDEX IF NOT EXISTS idx_tc_paciente        ON atendimentos_teleconsulta(paciente_id);
