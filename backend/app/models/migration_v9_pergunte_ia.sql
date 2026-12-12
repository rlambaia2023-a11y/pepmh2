-- v9: página "Pergunte à IA" (só professores, mentores e admin) — guarda as perguntas e respostas
CREATE TABLE IF NOT EXISTS pergunte_ia (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id  UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    pergunta    TEXT NOT NULL,
    resposta    TEXT NOT NULL,
    fontes      JSONB NOT NULL DEFAULT '[]',
    origem      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pergunte_ia_usuario ON pergunte_ia(usuario_id, created_at DESC);
