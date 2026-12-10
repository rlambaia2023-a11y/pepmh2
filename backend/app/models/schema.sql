-- PEPMH2 — Schema PostgreSQL especializado GO
-- Executar em ordem

-- Extensões
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─────────────────────────────────────────
-- MÉDICOS
-- ─────────────────────────────────────────
CREATE TABLE medicos (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL UNIQUE, -- Supabase Auth UID
  nome          TEXT NOT NULL,
  crm           TEXT NOT NULL UNIQUE,
  especialidade TEXT NOT NULL DEFAULT 'Ginecologia e Obstetrícia',
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- PACIENTES
-- ─────────────────────────────────────────
CREATE TABLE pacientes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id) ON DELETE CASCADE,
  nome            TEXT NOT NULL,
  data_nascimento DATE NOT NULL,
  cpf             TEXT,
  telefone        TEXT,
  email           TEXT,
  -- Histórico obstétrico
  gestacoes       INT DEFAULT 0,   -- G
  partos          INT DEFAULT 0,   -- P
  abortos         INT DEFAULT 0,   -- A
  cesareas        INT DEFAULT 0,   -- C
  -- Antecedentes
  alergias        TEXT,
  comorbidades    TEXT[],
  medicamentos    TEXT[],
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- PRONTUÁRIOS
-- ─────────────────────────────────────────
CREATE TYPE tipo_consulta AS ENUM (
  'ginecologica',
  'pre_natal',
  'pos_parto',
  'urgencia',
  'retorno',
  'oncologia',
  'reproducao_humana'
);

CREATE TABLE prontuarios (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  paciente_id     UUID REFERENCES pacientes(id) ON DELETE CASCADE,
  medico_id       UUID REFERENCES medicos(id),
  tipo            tipo_consulta NOT NULL,
  data_consulta   TIMESTAMPTZ DEFAULT NOW(),

  -- Texto livre do médico (input bruto)
  texto_livre     TEXT,

  -- SOAP gerado por IA
  soap_subjetivo  TEXT,
  soap_objetivo   TEXT,
  soap_avaliacao  TEXT,
  soap_plano      TEXT,

  -- Vitais
  pa_sistolica    INT,
  pa_diastolica   INT,
  fc              INT,
  peso_kg         NUMERIC(5,2),
  altura_cm       INT,
  temperatura     NUMERIC(4,1),
  spo2            INT,

  -- CID-10 sugerido pela IA
  cid_sugerido    TEXT,
  cid_confirmado  TEXT,

  -- Metadados IA
  ia_modelo       TEXT DEFAULT 'medgemma2',
  ia_tokens       INT,

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- PRÉ-NATAL (extensão do prontuário)
-- ─────────────────────────────────────────
CREATE TABLE pre_natal (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  prontuario_id   UUID REFERENCES prontuarios(id) ON DELETE CASCADE,
  paciente_id     UUID REFERENCES pacientes(id),

  -- Datas
  dum             DATE,
  dpp_calculada   DATE,
  dpp_usg         DATE,

  -- Idade gestacional
  ig_semanas      INT,
  ig_dias         INT,
  ig_metodo       TEXT DEFAULT 'DUM', -- DUM | USG | FIV

  -- Ultrassonografias
  usg_morfologica JSONB,
  usg_doppler     JSONB,

  -- Rastreamentos
  streptococo_b   BOOLEAN,
  toxoplasmose    TEXT,  -- imune | nao_imune | reagente
  sifilis         TEXT,
  hiv             TEXT,
  hepatite_b      TEXT,
  rubéola         TEXT,

  -- Rastreamento pré-eclâmpsia (1º tri)
  risco_pe_score  NUMERIC(5,4),
  aspirina_indicada BOOLEAN,

  -- Vitalidade fetal
  movimento_fetal TEXT,
  bcf             INT, -- batimentos cardíacos fetais

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- EXAMES
-- ─────────────────────────────────────────
CREATE TABLE exames (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  paciente_id   UUID REFERENCES pacientes(id),
  prontuario_id UUID REFERENCES prontuarios(id),
  tipo          TEXT NOT NULL, -- papanicolau | mamografia | colposcopia | etc
  data_coleta   DATE,
  resultado     TEXT,
  laudo_ia      TEXT, -- interpretação MedGemma
  arquivo_url   TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ÍNDICES
-- ─────────────────────────────────────────
CREATE INDEX idx_prontuarios_paciente ON prontuarios(paciente_id);
CREATE INDEX idx_prontuarios_medico   ON prontuarios(medico_id);
CREATE INDEX idx_pre_natal_paciente   ON pre_natal(paciente_id);
CREATE INDEX idx_exames_paciente      ON exames(paciente_id);

-- ─────────────────────────────────────────
-- RLS (Row Level Security) — LGPD
-- ─────────────────────────────────────────
ALTER TABLE pacientes  ENABLE ROW LEVEL SECURITY;
ALTER TABLE prontuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE pre_natal  ENABLE ROW LEVEL SECURITY;
ALTER TABLE exames     ENABLE ROW LEVEL SECURITY;

-- Médico só vê seus próprios pacientes
CREATE POLICY "medico_own_patients" ON pacientes
  USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));

CREATE POLICY "medico_own_prontuarios" ON prontuarios
  USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
