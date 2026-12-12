-- ════════════════════════════════════════════════════════════════════════════
-- MENTORIA_TEGO — v3: histórico unificado (aluno / professor / mentor)
-- Idempotente: pode rodar a cada inicialização. Não remove nada existente.
-- ════════════════════════════════════════════════════════════════════════════
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Log de eventos de estudo e de mentoria — alimenta todas as telas de histórico.
-- tipo: questao | caso | caso_resposta | flashcards | flashcard_revisao | resumo
--       | sala_entrada | sala_criada | anotacao_mentor
CREATE TABLE IF NOT EXISTS atividades_usuario (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id  UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo        TEXT NOT NULL,
    area_id     SMALLINT,
    topico      TEXT,
    titulo      TEXT,
    detalhe     JSONB NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ativ_usuario_data ON atividades_usuario(usuario_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ativ_tipo         ON atividades_usuario(tipo);

-- Respostas: campos extras para auditoria e comparação entre alunos
ALTER TABLE tego_respostas_v2 ADD COLUMN IF NOT EXISTS gabarito    CHAR(1);
ALTER TABLE tego_respostas_v2 ADD COLUMN IF NOT EXISTS topico      TEXT;
ALTER TABLE tego_respostas_v2 ADD COLUMN IF NOT EXISTS dificuldade TEXT;
CREATE INDEX IF NOT EXISTS idx_respostas_v2_usuario_data ON tego_respostas_v2(usuario_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_respostas_v2_questao      ON tego_respostas_v2(questao_id);

-- Flashcards: data da última revisão
ALTER TABLE tego_flashcards_v2 ADD COLUMN IF NOT EXISTS ultima_revisao TIMESTAMPTZ;

-- Anotações do professor/mentor sobre o aluno (acompanhamento individual)
CREATE TABLE IF NOT EXISTS mentoria_anotacoes (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    aluno_id    UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    autor_id    UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    texto       TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_anot_aluno ON mentoria_anotacoes(aluno_id, created_at DESC);

-- Presença em sala: evita duplicar a mesma entrada em poucos minutos
CREATE INDEX IF NOT EXISTS idx_aulas_sala ON aulas_mentoria(sala_id);
