-- v8: configurações simples do sistema (ex.: link do Google Meet da Sala Principal)
CREATE TABLE IF NOT EXISTS config_sistema (
    chave        TEXT PRIMARY KEY,
    valor        TEXT,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
