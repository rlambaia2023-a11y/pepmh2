-- Stub do schema auth (Supabase) para ambiente dev com PostgreSQL puro.
-- Em produção com Supabase este arquivo não é necessário.
CREATE SCHEMA IF NOT EXISTS auth;

CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT '00000000-0000-0000-0000-000000000000'::uuid $$;
