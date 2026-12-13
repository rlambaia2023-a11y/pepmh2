-- Registro dos backups (automáticos e manuais); os dados do backup em si ficam fora do banco
CREATE TABLE IF NOT EXISTS backup_log (
  id            BIGSERIAL PRIMARY KEY,
  origem        TEXT NOT NULL,            -- automatico | download | email_manual
  tamanho_bytes BIGINT,
  total_linhas  BIGINT,
  ok            BOOLEAN NOT NULL DEFAULT true,
  detalhe       TEXT,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_backup_log_criado ON backup_log (criado_em DESC);
