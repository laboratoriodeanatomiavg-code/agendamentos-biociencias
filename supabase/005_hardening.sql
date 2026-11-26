-- =============================================================================
-- 005_hardening.sql — Tabela de tentativas de login (brute force protection)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.login_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_chave TEXT NOT NULL,
  ip TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para performance nas consultas de bloqueio
CREATE INDEX IF NOT EXISTS idx_login_attempts_nome_chave ON public.login_attempts(nome_chave, created_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON public.login_attempts(ip, created_at);

-- RLS: Acessada apenas pelo service_role (backend admin client)
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

-- Garantir acesso total ao service_role
GRANT ALL ON public.login_attempts TO service_role;
