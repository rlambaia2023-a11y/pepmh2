-- MENTORIA_TEGO — v5: confirmação de e-mail por código no cadastro. Idempotente.
-- Usuários que já existem ficam como confirmados (DEFAULT TRUE); só cadastros novos precisam confirmar.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS email_confirmado BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS email_codigos (
    usuario_id   UUID PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    codigo_hash  TEXT NOT NULL,
    expira_em    TIMESTAMPTZ NOT NULL,
    tentativas   INT NOT NULL DEFAULT 0,
    enviado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
