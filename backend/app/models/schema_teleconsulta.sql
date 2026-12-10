-- PEPMH2 — Schema Teleconsulta
-- Sessões de videochamada LGPD-compliant
-- Suporta WebRTC direto (Jitsi self-hosted) ou Daily.co como provider

-- ─────────────────────────────────────────
-- SALAS DE TELECONSULTA
-- ─────────────────────────────────────────
CREATE TYPE tc_provider AS ENUM ('jitsi', 'daily', 'webrtc_local');
CREATE TYPE tc_status   AS ENUM (
  'agendada',
  'sala_aberta',       -- médico abriu a sala
  'paciente_aguarda',  -- paciente entrou na sala de espera
  'em_andamento',      -- ambos conectados
  'encerrada',
  'cancelada',
  'falha_tecnica'
);

CREATE TABLE teleconsultas (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id),
  paciente_id     UUID REFERENCES pacientes(id),
  consulta_id     UUID REFERENCES consultas(id),  -- consulta da agenda

  -- Sala e provider
  provider        tc_provider DEFAULT 'jitsi',
  sala_id         TEXT NOT NULL,       -- nome único da sala (UUID ou hash)
  sala_url_medico TEXT,                -- URL para o médico (com moderação)
  sala_url_pac    TEXT,                -- URL para a paciente
  token_medico    TEXT,                -- JWT do provider (se Daily)
  token_pac       TEXT,

  -- Estado
  status          tc_status DEFAULT 'agendada',
  agendada_para   TIMESTAMPTZ,
  aberta_em       TIMESTAMPTZ,
  iniciada_em     TIMESTAMPTZ,         -- quando ambos conectaram
  encerrada_em    TIMESTAMPTZ,
  duracao_seg     INT GENERATED ALWAYS AS (
    CASE WHEN iniciada_em IS NOT NULL AND encerrada_em IS NOT NULL
         THEN EXTRACT(EPOCH FROM (encerrada_em - iniciada_em))::INT
         ELSE NULL END
  ) STORED,

  -- Prontuário gerado
  prontuario_id   UUID REFERENCES prontuarios(id),
  notas_durante   TEXT,                -- rascunho anotado durante a chamada
  motivo          TEXT,
  tipo_consulta   TEXT DEFAULT 'teleconsulta',

  -- LGPD / consentimento
  consentimento_gravacao BOOLEAN DEFAULT FALSE,
  gravacao_url    TEXT,                -- só se consentimento = true

  -- Link de acesso da paciente (tokenizado)
  link_token      TEXT UNIQUE NOT NULL DEFAULT gen_random_uuid()::TEXT,
  link_expira_em  TIMESTAMPTZ,
  link_acessado   INT DEFAULT 0,

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- SALA DE ESPERA VIRTUAL
-- ─────────────────────────────────────────
CREATE TABLE tc_sala_espera (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  teleconsulta_id UUID REFERENCES teleconsultas(id) ON DELETE CASCADE,
  paciente_id     UUID REFERENCES pacientes(id),
  entrou_em       TIMESTAMPTZ DEFAULT NOW(),
  admitida_em     TIMESTAMPTZ,
  saiu_em         TIMESTAMPTZ,
  motivo_queixa   TEXT,       -- informado pela paciente ao entrar
  device_info     TEXT,       -- browser/SO da paciente (diagnóstico técnico)
  aguardando      BOOLEAN GENERATED ALWAYS AS (admitida_em IS NULL AND saiu_em IS NULL) STORED
);

-- ─────────────────────────────────────────
-- MENSAGENS DE CHAT DA SESSÃO
-- ─────────────────────────────────────────
CREATE TYPE tc_msg_role AS ENUM ('medico', 'paciente', 'sistema');

CREATE TABLE tc_chat (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  teleconsulta_id UUID REFERENCES teleconsultas(id) ON DELETE CASCADE,
  role            tc_msg_role NOT NULL,
  conteudo        TEXT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- EVENTOS DE CONEXÃO (diagnóstico técnico)
-- ─────────────────────────────────────────
CREATE TABLE tc_eventos (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  teleconsulta_id UUID REFERENCES teleconsultas(id) ON DELETE CASCADE,
  participante    TEXT,   -- 'medico' | 'paciente'
  evento          TEXT,   -- 'conectou' | 'desconectou' | 'reconectou' | 'camera_off' | 'mic_off'
  ts              TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ÍNDICES
-- ─────────────────────────────────────────
CREATE INDEX idx_tc_medico    ON teleconsultas(medico_id, agendada_para);
CREATE INDEX idx_tc_paciente  ON teleconsultas(paciente_id);
CREATE INDEX idx_tc_status    ON teleconsultas(status);
CREATE INDEX idx_tc_token     ON teleconsultas(link_token);
CREATE INDEX idx_tc_espera    ON tc_sala_espera(teleconsulta_id, aguardando);

-- RLS
ALTER TABLE teleconsultas    ENABLE ROW LEVEL SECURITY;
ALTER TABLE tc_sala_espera   ENABLE ROW LEVEL SECURITY;
ALTER TABLE tc_chat          ENABLE ROW LEVEL SECURITY;

CREATE POLICY "medico_tc"      ON teleconsultas  USING (medico_id  = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_espera"  ON tc_sala_espera USING (EXISTS (SELECT 1 FROM teleconsultas t WHERE t.id = teleconsulta_id AND t.medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid())));
CREATE POLICY "medico_chat"    ON tc_chat        USING (EXISTS (SELECT 1 FROM teleconsultas t WHERE t.id = teleconsulta_id AND t.medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid())));
