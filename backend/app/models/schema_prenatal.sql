-- PEPMH2 — Schema Pré-natal completo
-- Baseado em protocolos FEBRASGO / MS Brasil

-- ─────────────────────────────────────────
-- GESTAÇÃO (registro central)
-- ─────────────────────────────────────────
CREATE TABLE gestacoes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  paciente_id     UUID REFERENCES pacientes(id) ON DELETE CASCADE,
  medico_id       UUID REFERENCES medicos(id),
  numero          INT NOT NULL DEFAULT 1,  -- G1, G2...
  status          TEXT NOT NULL DEFAULT 'em_curso',
  -- 'em_curso' | 'concluida_parto' | 'concluida_aborto' | 'concluida_obito_fetal'

  -- Datas base
  dum             DATE,
  dpp_dum         DATE GENERATED ALWAYS AS (dum + INTERVAL '280 days') STORED,
  dpp_usg         DATE,
  dpp_adotada     DATE,
  ig_metodo       TEXT DEFAULT 'DUM',  -- DUM | USG_1T | USG_2T | FIV

  -- Gemelaridade
  gemelar         BOOLEAN DEFAULT FALSE,
  tipo_gemelar    TEXT,  -- monocoriônica | bicoriônica | tripla...
  numero_fetos    INT DEFAULT 1,

  -- Risco clínico calculado
  risco_pe        TEXT,   -- baixo | intermediario | alto
  risco_prematuridade TEXT,
  risco_dmg       TEXT,

  -- Parto (preenchido ao final)
  data_parto      DATE,
  tipo_parto      TEXT,   -- vaginal | cesariana | forcipe
  idade_gestacional_parto TEXT,
  peso_rn         NUMERIC(5,0),  -- gramas
  apgar_1min      INT,
  apgar_5min      INT,

  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CONSULTAS PRÉ-NATAL (cada visita)
-- ─────────────────────────────────────────
CREATE TABLE consultas_prenatal (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gestacao_id     UUID REFERENCES gestacoes(id) ON DELETE CASCADE,
  paciente_id     UUID REFERENCES pacientes(id),
  medico_id       UUID REFERENCES medicos(id),
  data_consulta   TIMESTAMPTZ DEFAULT NOW(),

  -- Idade gestacional na consulta
  ig_semanas      INT NOT NULL,
  ig_dias         INT NOT NULL DEFAULT 0,
  trimestre       INT GENERATED ALWAYS AS (
    CASE
      WHEN ig_semanas <= 13 THEN 1
      WHEN ig_semanas <= 27 THEN 2
      ELSE 3
    END
  ) STORED,

  -- Vitais maternas
  peso_kg         NUMERIC(5,2),
  pa_sistolica    INT,
  pa_diastolica   INT,
  fc              INT,
  altura_uterina_cm INT,
  edema           TEXT,  -- ausente | +/4+ | ++/4+ | +++/4+ | ++++/4+

  -- Vitalidade fetal
  bcf             INT,
  movimentacao    TEXT,  -- presente | ausente | diminuida
  apresentacao    TEXT,  -- cefalica | pelve | transversa
  situacao        TEXT,  -- longitudinal | transversa | obliqua

  -- Texto livre + SOAP IA
  texto_livre     TEXT,
  soap_subjetivo  TEXT,
  soap_objetivo   TEXT,
  soap_avaliacao  TEXT,
  soap_plano      TEXT,

  -- Alertas gerados pela IA
  alertas         JSONB DEFAULT '[]',

  -- CID
  cid_confirmado  TEXT DEFAULT 'Z34',  -- Supervisão de gravidez normal

  -- Fonte da IA
  ia_fonte        TEXT DEFAULT 'ollama',

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ULTRASSONOGRAFIAS
-- ─────────────────────────────────────────
CREATE TABLE ultrassonografias (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gestacao_id     UUID REFERENCES gestacoes(id) ON DELETE CASCADE,
  data_exame      DATE NOT NULL,
  tipo            TEXT NOT NULL,
  -- 'morfologica_1t' | 'morfologica_2t' | 'doppler' | 'perfil_biofisico'
  -- 'translucencia_nucal' | 'cervical' | 'rotina' | 'doppler_umbilical'

  ig_semanas_usg  INT,
  ig_dias_usg     INT,

  -- Biometria fetal (mm)
  dbp             NUMERIC(5,1),  -- diâmetro biparietal
  dof             NUMERIC(5,1),  -- diâmetro occipitofrontal
  ca              NUMERIC(5,1),  -- circunferência abdominal
  cf              NUMERIC(5,1),  -- comprimento do fêmur
  cc              NUMERIC(5,1),  -- circunferência cefálica

  -- Peso estimado (gramas)
  peso_estimado   INT,
  percentil_peso  INT,

  -- 1º trimestre
  tn_mm           NUMERIC(4,2),  -- translucência nucal
  osso_nasal      TEXT,
  ducto_venoso    TEXT,
  osso_nasal_presente BOOLEAN,

  -- Placenta e líquido
  localizacao_placenta TEXT,
  insercao_cordao TEXT,
  ila             NUMERIC(5,1),  -- índice de líquido amniótico
  ila_classificacao TEXT,  -- normal | aumentado | diminuido | oligodrâmnio | polidrâmnio

  -- Colo uterino
  colo_mm         INT,
  funil           BOOLEAN DEFAULT FALSE,

  -- Doppler
  ip_umbilical    NUMERIC(5,3),
  ip_cerebral_medio NUMERIC(5,3),
  ip_uterina_esq  NUMERIC(5,3),
  ip_uterina_dir  NUMERIC(5,3),
  relacao_cerebroplacentaria NUMERIC(5,3),
  diastole_zero_umbilical BOOLEAN DEFAULT FALSE,
  diastole_reversa_umbilical BOOLEAN DEFAULT FALSE,

  laudo           TEXT,
  laudo_ia        TEXT,  -- interpretação MedGemma
  arquivo_url     TEXT,

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- EXAMES LABORATORIAIS PRÉ-NATAL
-- ─────────────────────────────────────────
CREATE TABLE exames_prenatal (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gestacao_id     UUID REFERENCES gestacoes(id) ON DELETE CASCADE,
  data_coleta     DATE,
  trimestre       INT,

  -- Hemograma
  hb              NUMERIC(4,1),
  ht              NUMERIC(4,1),
  leucocitos      INT,
  plaquetas       INT,

  -- Tipagem
  tipo_sanguineo  TEXT,
  fator_rh        TEXT,
  coombs_indireto TEXT,

  -- Glicose
  glicemia_jejum  NUMERIC(5,1),
  ttgo_1h         NUMERIC(5,1),
  ttgo_2h         NUMERIC(5,1),
  hba1c           NUMERIC(4,2),

  -- Infecciosos
  sifilis_vdrl    TEXT,
  sifilis_treponemica TEXT,
  toxoplasmose_igm TEXT,
  toxoplasmose_igg TEXT,
  toxoplasmose_avidez NUMERIC(5,2),
  rubéola_igm     TEXT,
  rubéola_igg     TEXT,
  cmv_igm         TEXT,
  cmv_igg         TEXT,
  hiv_1_2         TEXT,
  hepatite_b_hbsag TEXT,
  hepatite_b_hbsac TEXT,
  hepatite_c      TEXT,
  htlv_1_2        TEXT,
  strep_b_cultura TEXT,  -- coleta 35-37 semanas
  urocultura      TEXT,

  -- Urina
  exame_urina_eas TEXT,
  proteinuria_24h NUMERIC(6,1),  -- mg/24h

  -- Marcadores rastreamento
  papp_a          NUMERIC(8,3),  -- múltiplos da mediana
  bhcg_livre      NUMERIC(8,3),
  plgf            NUMERIC(8,2),
  sflt1           NUMERIC(8,2),
  ratio_sflt1_plgf NUMERIC(8,2),

  -- TSH
  tsh             NUMERIC(6,3),
  t4_livre        NUMERIC(5,2),

  -- Interpretação IA
  interpretacao_ia TEXT,

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- RASTREAMENTO PRÉ-ECLÂMPSIA (1º TRIMESTRE)
-- ─────────────────────────────────────────
CREATE TABLE rastreamento_pe (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gestacao_id     UUID REFERENCES gestacoes(id) ON DELETE CASCADE UNIQUE,
  data_avaliacao  DATE,
  ig_avaliacao    TEXT DEFAULT '11-13+6',

  -- Fatores maternos
  idade_materna   INT,
  peso_kg         NUMERIC(5,2),
  altura_cm       INT,
  imc             NUMERIC(5,2),
  etnia           TEXT,
  concepcao       TEXT,  -- espontanea | fiv | inseminacao
  fumo            BOOLEAN,

  -- História obstétrica
  pe_anterior     BOOLEAN DEFAULT FALSE,
  gestacao_anterior INT DEFAULT 0,
  intervalo_gestacional_anos INT,

  -- Comorbidades
  has_cronica     BOOLEAN DEFAULT FALSE,
  diabetes        BOOLEAN DEFAULT FALSE,
  nefropatia      BOOLEAN DEFAULT FALSE,
  les             BOOLEAN DEFAULT FALSE,
  trombofilias    BOOLEAN DEFAULT FALSE,
  gemelar         BOOLEAN DEFAULT FALSE,

  -- Marcadores biofísicos
  pa_media        NUMERIC(5,1),
  ip_uterina_media NUMERIC(5,3),

  -- Marcadores bioquímicos
  papp_a_mom      NUMERIC(5,3),
  plgf_mom        NUMERIC(5,3),

  -- Resultado
  risco_pe_precoce  NUMERIC(10,6),  -- <34 semanas
  risco_pe_tardio   NUMERIC(10,6),  -- >=34 semanas
  risco_pe_total    NUMERIC(10,6),
  classificacao   TEXT,  -- baixo | intermediario | alto

  -- Conduta
  aspirina_indicada BOOLEAN,
  dose_aspirina   INT DEFAULT 150,  -- mg
  inicio_aspirina TEXT DEFAULT 'antes de 16 semanas',
  calcio_indicado BOOLEAN,

  -- Interpretação IA
  analise_ia      TEXT,

  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ÍNDICES
-- ─────────────────────────────────────────
CREATE INDEX idx_gestacoes_paciente        ON gestacoes(paciente_id);
CREATE INDEX idx_consultas_pn_gestacao     ON consultas_prenatal(gestacao_id);
CREATE INDEX idx_usg_gestacao              ON ultrassonografias(gestacao_id);
CREATE INDEX idx_exames_pn_gestacao        ON exames_prenatal(gestacao_id);
CREATE INDEX idx_rastreamento_pe_gestacao  ON rastreamento_pe(gestacao_id);

-- RLS
ALTER TABLE gestacoes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultas_prenatal  ENABLE ROW LEVEL SECURITY;
ALTER TABLE ultrassonografias   ENABLE ROW LEVEL SECURITY;
ALTER TABLE exames_prenatal     ENABLE ROW LEVEL SECURITY;
ALTER TABLE rastreamento_pe     ENABLE ROW LEVEL SECURITY;

CREATE POLICY "medico_gestacoes" ON gestacoes
  USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
CREATE POLICY "medico_consultas_pn" ON consultas_prenatal
  USING (medico_id = (SELECT id FROM medicos WHERE user_id = auth.uid()));
