-- APROVA_TEGO — v12: exames do pré-natal ligados à ficha da paciente. Idempotente; só cria, não altera nem apaga dado.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS exames_prenatal_usuario (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id   UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    paciente_id  UUID NOT NULL REFERENCES pacientes_usuario(id) ON DELETE CASCADE,
    tipo         TEXT NOT NULL CHECK (tipo IN ('laboratorial', 'ultrassom', 'outro')),
    nome         TEXT NOT NULL CHECK (length(trim(nome)) >= 2),
    data_exame   DATE NOT NULL,
    resultado    TEXT,
    observacoes  TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_exames_pn_paciente ON exames_prenatal_usuario(paciente_id, data_exame);
CREATE INDEX IF NOT EXISTS idx_exames_pn_usuario  ON exames_prenatal_usuario(usuario_id);
