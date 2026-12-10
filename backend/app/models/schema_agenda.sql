-- PEPMH2 — Schema Agenda GO
-- Agendamentos, bloqueios, lembretes e retornos protocolares

-- ─────────────────────────────────────────
-- CONFIGURAÇÃO DO CONSULTÓRIO
-- ─────────────────────────────────────────
CREATE TABLE agenda_config (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id) UNIQUE,

  -- Horário de funcionamento (por dia da semana 0=dom..6=sab)
  dias_semana     INT[] DEFAULT '{1,2,3,4,5}',  -- seg-sex
  hora_inicio     TIME DEFAULT '08:00',
  hora_fim        TIME DEFAULT '18:00',
  intervalo_almoco_inicio TIME DEFAULT '12:00',
  intervalo_almoco_fim    TIME DEFAULT '13:00',

  -- Durações padrão por tipo (minutos)
  duracao_ginecologica    INT DEFAULT 30,
  duracao_pre_natal       INT DEFAULT 20,
  duracao_pos_parto       INT DEFAULT 30,
  duracao_urgencia        INT DEFAULT 45,
  duracao_retorno         INT DEFAULT 20,
  duracao_oncologia       INT DEFAULT 40,
  duracao_reproducao      INT DEFAULT 50,
  duracao_primeira_vez    INT DEFAULT 60,

  -- Configurações
  max_consultas_dia       INT DEFAULT 20,
  antecedencia_minima_h   INT DEFAULT 2,    -- horas mínimas para agendar
  lembrete_24h            BOOLEAN DEFAULT TRUE,
  lembrete_2h             BOOLEAN DEFAULT TRUE,

  created_at              TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- TIPOS DE CONSULTA GO
-- ─────────────────────────────────────────
CREATE TYPE consulta_status AS ENUM (
  'agendada',
  'confirmada',
  'em_atendimento',
  'realizada',
  'cancelada_medico',
  'cancelada_paciente',
  'falta',
  'remarcada'
);

CREATE TYPE consulta_origem AS ENUM (
  'medico',           -- agendado pelo médico/recepção
  'paciente_app',     -- agendado pela paciente via app
  'retorno_automatico' -- gerado automaticamente pelo protocolo pré-natal
);

-- ─────────────────────────────────────────
-- CONSULTAS (AGENDAMENTOS)
-- ─────────────────────────────────────────
CREATE TABLE consultas (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id),
  paciente_id     UUID REFERENCES pacientes(id),
  gestacao_id     UUID REFERENCES gestacoes(id),  -- nulo se não pré-natal

  tipo            TEXT NOT NULL,
  -- 'ginecologica' | 'pre_natal' | 'pos_parto' | 'urgencia'
  -- 'retorno' | 'oncologia' | 'reproducao' | 'primeira_vez'

  data_hora       TIMESTAMPTZ NOT NULL,
  duracao_min     INT NOT NULL DEFAULT 30,
  data_hora_fim   TIMESTAMPTZ GENERATED ALWAYS AS
    (data_hora + (duracao_min || ' minutes')::INTERVAL) STORED,

  status          consulta_status DEFAULT 'agendada',
  origem          consulta_origem DEFAULT 'medico',

  -- Dados clínicos pré-consulta
  motivo          TEXT,
  ig_prevista     TEXT,                -- ex: "28s3d" para pré-natal
  observacoes     TEXT,

  -- Dados pós-consulta
  prontuario_id   UUID REFERENCES prontuarios(id),
  realizada_em    TIMESTAMPTZ,

  -- Cancelamento
  cancelamento_motivo TEXT,
  cancelado_em        TIMESTAMPTZ,
  cancelado_por       TEXT,           -- 'medico' | 'paciente'

  -- Remarcação
  remarcada_para  UUID,               -- id da nova consulta

  -- Protocolo
  protocolo_retorno TEXT,             -- ex: 'pre_natal_28s' (origem do agendamento)
  sequencia_prenatal INT,             -- número da consulta no pré-natal (1ª, 2ª...)

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Constraint: não permitir duas consultas no mesmo horário para o mesmo médico
CREATE UNIQUE INDEX idx_consultas_horario_medico
  ON consultas(medico_id, data_hora)
  WHERE status NOT IN ('cancelada_medico', 'cancelada_paciente', 'falta', 'remarcada');

-- ─────────────────────────────────────────
-- BLOQUEIOS DE AGENDA
-- ─────────────────────────────────────────
CREATE TABLE agenda_bloqueios (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id),
  inicio          TIMESTAMPTZ NOT NULL,
  fim             TIMESTAMPTZ NOT NULL,
  motivo          TEXT,
  -- 'ferias' | 'congresso' | 'cirurgia' | 'plantao' | 'feriado' | 'outro'
  recorrente      BOOLEAN DEFAULT FALSE,
  recorrencia_regra TEXT,             -- RRULE (iCal) para bloqueios recorrentes
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- LEMBRETES E NOTIFICAÇÕES
-- ─────────────────────────────────────────
CREATE TYPE lembrete_status AS ENUM ('pendente', 'enviado', 'falhou');
CREATE TYPE lembrete_canal  AS ENUM ('whatsapp', 'sms', 'email', 'push');

CREATE TABLE agenda_lembretes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  consulta_id     UUID REFERENCES consultas(id) ON DELETE CASCADE,
  paciente_id     UUID REFERENCES pacientes(id),
  canal           lembrete_canal DEFAULT 'whatsapp',
  enviar_em       TIMESTAMPTZ NOT NULL,
  mensagem        TEXT NOT NULL,
  status          lembrete_status DEFAULT 'pendente',
  enviado_em      TIMESTAMPTZ,
  erro            TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- PROTOCOLOS DE RETORNO PRÉ-NATAL
-- ─────────────────────────────────────────
-- Tabela de referência: quantas semanas até a próxima consulta
CREATE TABLE prenatal_protocolo_retorno (
  ig_atual_semanas_min INT NOT NULL,
  ig_atual_semanas_max INT NOT NULL,
  intervalo_semanas    INT NOT NULL,  -- semanas até a próxima consulta
  tipo_consulta        TEXT NOT NULL,
  observacao           TEXT,
  PRIMARY KEY (ig_atual_semanas_min, ig_atual_semanas_max)
);

INSERT INTO prenatal_protocolo_retorno VALUES
  (  6,  27, 4,  'pre_natal', 'Consultas mensais no 1º e 2º trimestre'),
  ( 28,  35, 2,  'pre_natal', 'Consultas quinzenais no 3º trimestre'),
  ( 36,  40, 1,  'pre_natal', 'Consultas semanais perto do termo'),
  ( 41,  99, 2,  'pre_natal', 'Pós-termo: consulta em 48h para vitalidade');

-- ─────────────────────────────────────────
-- FILA DE ESPERA
-- ─────────────────────────────────────────
CREATE TABLE agenda_fila_espera (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medico_id       UUID REFERENCES medicos(id),
  paciente_id     UUID REFERENCES pacientes(id),
  tipo            TEXT NOT NULL,
  preferencia_data DATE,
  preferencia_periodo TEXT,  -- 'manha' | 'tarde' | 'qualquer'
  prioridade      INT DEFAULT 0,  -- 0=normal, 1=urgente
  ativo           BOOLEAN DEFAULT TRUE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ÍNDICES
-- ─────────────────────────────────────────
CREATE INDEX idx_consultas_medico_data  ON consultas(medico_id, data_hora);
CREATE INDEX idx_consultas_paciente     ON consultas(paciente_id);
CREATE INDEX idx_consultas_status       ON consultas(status);
CREATE INDEX idx_bloqueios_medico       ON agenda_bloqueios(medico_id, inicio, fim);
CREATE INDEX idx_lembretes_envio        ON agenda_lembretes(enviar_em, status);

-- RLS
ALTER TABLE consultas          ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenda_bloqueios   ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenda_lembretes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenda_config      ENABLE ROW LEVEL SECURITY;

CREATE POLICY "medico_consultas"   ON consultas        USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_bloqueios"   ON agenda_bloqueios USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_config"      ON agenda_config    USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
