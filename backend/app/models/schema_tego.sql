-- PEPMH2 — Schema TEGO
-- Banco de questões, simulados e desempenho

-- ─────────────────────────────────────────
-- ÁREAS E TÓPICOS DO TEGO
-- ─────────────────────────────────────────
CREATE TABLE tego_areas (
  id    SMALLINT PRIMARY KEY,
  nome  TEXT NOT NULL,
  sigla TEXT NOT NULL
);

INSERT INTO tego_areas VALUES
  (1,  'Obstetrícia Normal',                    'OBN'),
  (2,  'Obstetrícia de Alto Risco',              'OAR'),
  (3,  'Ginecologia Geral',                      'GIN'),
  (4,  'GO Oncológica',                          'GOO'),
  (5,  'Reprodução Humana Assistida',            'RHA'),
  (6,  'Endocrinologia Ginecológica',            'END'),
  (7,  'Mastologia',                             'MAS'),
  (8,  'Uroginecologia e Assoalho Pélvico',      'URO'),
  (9,  'Infecções Genitais / IST',               'IST'),
  (10, 'Contracepção e Planejamento Familiar',   'CON'),
  (11, 'Climatério e Menopausa',                 'CLI'),
  (12, 'Medicina Fetal e Diagnóstico Pré-natal', 'MFE');

-- ─────────────────────────────────────────
-- BANCO DE QUESTÕES
-- ─────────────────────────────────────────
CREATE TYPE tego_dificuldade AS ENUM ('facil', 'medio', 'dificil');
CREATE TYPE tego_fonte        AS ENUM ('tego_historico', 'ia_gerada', 'medico_cadastrada');

CREATE TABLE tego_questoes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  area_id         SMALLINT REFERENCES tego_areas(id),
  topico          TEXT,                          -- ex: 'Pré-eclâmpsia', 'Câncer de colo'
  ano_tego        INT,                           -- ano da prova original (se histórico)
  fonte           tego_fonte DEFAULT 'ia_gerada',
  dificuldade     tego_dificuldade DEFAULT 'medio',

  -- Enunciado
  enunciado       TEXT NOT NULL,
  contexto_clinico TEXT,                         -- vinheta clínica separada (casos)

  -- Alternativas (A-E)
  alternativa_a   TEXT NOT NULL,
  alternativa_b   TEXT NOT NULL,
  alternativa_c   TEXT NOT NULL,
  alternativa_d   TEXT NOT NULL,
  alternativa_e   TEXT,

  -- Gabarito e explicação
  gabarito        CHAR(1) NOT NULL,              -- A | B | C | D | E
  explicacao      TEXT NOT NULL,
  referencia      TEXT,                          -- ex: 'FEBRASGO 2022, cap. 12'
  palavras_chave  TEXT[],

  -- Métricas de uso
  total_respostas INT DEFAULT 0,
  total_acertos   INT DEFAULT 0,
  taxa_acerto     NUMERIC(5,2) GENERATED ALWAYS AS (
    CASE WHEN total_respostas > 0
         THEN (total_acertos::NUMERIC / total_respostas) * 100
         ELSE 0 END
  ) STORED,

  ativo           BOOLEAN DEFAULT TRUE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- SIMULADOS
-- ─────────────────────────────────────────
CREATE TYPE simulado_modo AS ENUM ('aleatorio', 'por_area', 'adaptativo', 'tego_completo');

CREATE TABLE tego_simulados (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id),
  modo            simulado_modo DEFAULT 'aleatorio',
  areas_selecionadas SMALLINT[],                 -- nulo = todas as áreas
  total_questoes  INT DEFAULT 100,
  tempo_minutos   INT DEFAULT 180,               -- 3h (padrão TEGO)
  dificuldade     tego_dificuldade,              -- nulo = adaptativo

  -- Estado
  status          TEXT DEFAULT 'em_andamento',   -- em_andamento | concluido | abandonado
  iniciado_em     TIMESTAMPTZ DEFAULT NOW(),
  concluido_em    TIMESTAMPTZ,

  -- Resultado
  total_respondidas INT DEFAULT 0,
  total_acertos   INT DEFAULT 0,
  nota_percentual NUMERIC(5,2),
  aprovado        BOOLEAN,                       -- >= 60% = aprovado (padrão TEGO)

  -- Análise IA
  analise_ia      TEXT,                          -- feedback geral do desempenho
  pontos_fortes   TEXT[],
  pontos_fracos   TEXT[],

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- RESPOSTAS DO SIMULADO
-- ─────────────────────────────────────────
CREATE TABLE tego_respostas (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  simulado_id     UUID REFERENCES tego_simulados(id) ON DELETE CASCADE,
  questao_id      UUID REFERENCES tego_questoes(id),
  medico_id       UUID REFERENCES medicos(id),
  ordem           INT NOT NULL,
  resposta        CHAR(1),                       -- nulo = não respondida
  correta         BOOLEAN,
  tempo_segundos  INT,                           -- tempo gasto na questão
  marcada_revisao BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- DESEMPENHO POR ÁREA (view agregada)
-- ─────────────────────────────────────────
CREATE VIEW tego_desempenho_por_area AS
SELECT
  r.medico_id,
  q.area_id,
  a.nome AS area_nome,
  COUNT(*)                                        AS total,
  SUM(CASE WHEN r.correta THEN 1 ELSE 0 END)      AS acertos,
  ROUND(AVG(CASE WHEN r.correta THEN 100.0 ELSE 0 END), 1) AS taxa_acerto
FROM tego_respostas r
JOIN tego_questoes q ON r.questao_id = q.id
JOIN tego_areas a    ON q.area_id = a.id
WHERE r.resposta IS NOT NULL
GROUP BY r.medico_id, q.area_id, a.nome;

-- ─────────────────────────────────────────
-- FLASHCARDS
-- ─────────────────────────────────────────
CREATE TYPE flashcard_nivel AS ENUM ('novo', 'aprendendo', 'revisao', 'dominado');

CREATE TABLE tego_flashcards (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id),
  area_id         SMALLINT REFERENCES tego_areas(id),
  topico          TEXT,
  frente          TEXT NOT NULL,                 -- pergunta / conceito
  verso           TEXT NOT NULL,                 -- resposta / definição
  nivel           flashcard_nivel DEFAULT 'novo',
  proxima_revisao DATE DEFAULT CURRENT_DATE,
  intervalo_dias  INT DEFAULT 1,                 -- algoritmo SM-2
  facilidade      NUMERIC(4,2) DEFAULT 2.5,
  total_revisoes  INT DEFAULT 0,
  fonte           TEXT DEFAULT 'ia_gerada',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CASOS CLÍNICOS INTERATIVOS
-- ─────────────────────────────────────────
CREATE TABLE tego_casos (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  area_id         SMALLINT REFERENCES tego_areas(id),
  titulo          TEXT NOT NULL,
  dificuldade     tego_dificuldade DEFAULT 'medio',
  apresentacao    TEXT NOT NULL,                 -- vinheta inicial
  evolucoes       JSONB,                         -- [{turno, dados, pergunta_ia}]
  aprendizado     TEXT,                          -- resumo do que o caso ensina
  palavras_chave  TEXT[],
  fonte           tego_fonte DEFAULT 'ia_gerada',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Sessões de caso por médico
CREATE TABLE tego_caso_sessoes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  caso_id         UUID REFERENCES tego_casos(id),
  medico_id       UUID REFERENCES medicos(id),
  historico_chat  JSONB DEFAULT '[]',           -- [{role, content, timestamp}]
  concluido       BOOLEAN DEFAULT FALSE,
  avaliacao_ia    TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ÍNDICES
-- ─────────────────────────────────────────
CREATE INDEX idx_questoes_area       ON tego_questoes(area_id);
CREATE INDEX idx_questoes_dific      ON tego_questoes(dificuldade);
CREATE INDEX idx_respostas_simulado  ON tego_respostas(simulado_id);
CREATE INDEX idx_respostas_medico    ON tego_respostas(medico_id);
CREATE INDEX idx_flashcards_revisao  ON tego_flashcards(medico_id, proxima_revisao);

-- RLS
ALTER TABLE tego_simulados    ENABLE ROW LEVEL SECURITY;
ALTER TABLE tego_respostas    ENABLE ROW LEVEL SECURITY;
ALTER TABLE tego_flashcards   ENABLE ROW LEVEL SECURITY;
ALTER TABLE tego_caso_sessoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "medico_simulados"    ON tego_simulados    USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_respostas"    ON tego_respostas    USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_flashcards"   ON tego_flashcards   USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_caso_sessoes" ON tego_caso_sessoes USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
