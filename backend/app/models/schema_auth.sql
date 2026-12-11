-- Autenticação e usuários MENTORIA_TEGO
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS usuarios (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome        TEXT NOT NULL,
    email       TEXT UNIQUE NOT NULL,
    senha_hash  TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'aluno' CHECK (role IN ('admin', 'professor', 'mentor', 'aluno')),
    ativo       BOOLEAN NOT NULL DEFAULT true,
    bio         TEXT,
    avatar_url  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usuarios_email ON usuarios(email);
CREATE INDEX IF NOT EXISTS idx_usuarios_role  ON usuarios(role);

-- Coluna de status de cadastro (idempotente)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cadastro_status TEXT NOT NULL DEFAULT 'aprovado';

-- Salas de mentoria (referência para histórico)
CREATE TABLE IF NOT EXISTS salas_mentoria (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome            TEXT NOT NULL,
    jitsi_room_id   TEXT UNIQUE NOT NULL,
    criada_por      UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    max_participantes INT NOT NULL DEFAULT 12,
    ativa           BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Banco de dados por aluno (progresso e configurações)
CREATE TABLE IF NOT EXISTS banco_aluno (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID UNIQUE NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tego_sessoes    INT NOT NULL DEFAULT 0,
    tego_acertos    INT NOT NULL DEFAULT 0,
    tego_total      INT NOT NULL DEFAULT 0,
    areas_fortes    TEXT[] DEFAULT '{}',
    areas_fracas    TEXT[] DEFAULT '{}',
    preferencias    JSONB DEFAULT '{}',
    notas           TEXT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Banco de dados por professor/mentor
CREATE TABLE IF NOT EXISTS banco_professor (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID UNIQUE NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    especialidades  TEXT[] DEFAULT '{}',
    turmas          TEXT[] DEFAULT '{}',
    materiais       JSONB DEFAULT '[]',
    notas_admin     TEXT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Credenciais WebAuthn (Face ID / impressão digital)
CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    credential_id   TEXT NOT NULL UNIQUE,   -- base64url do credential.id
    public_key      BYTEA NOT NULL,          -- chave pública CBOR (py_webauthn)
    sign_count      BIGINT NOT NULL DEFAULT 0,
    device_name     TEXT,                    -- ex.: "iPhone 15 — Face ID"
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_webauthn_usuario ON webauthn_credentials(usuario_id);
