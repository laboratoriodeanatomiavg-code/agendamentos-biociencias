-- =============================================================================
-- 012_pin_reset_and_expiration.sql — Reset de PIN (Admin) e Expiração de PIN
-- Idempotente: pode ser executado múltiplas vezes sem erro no SQL Editor do Supabase.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Adicionar colunas de controle de reset e expiração na tabela app_users
ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS pin_reset_pendente boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS pin_expira_em timestamptz;

UPDATE public.app_users
SET pin_reset_pendente = false
WHERE pin_reset_pendente IS NULL;

-- Atualizar permissão de leitura em app_users para incluir as novas colunas (sem expor pin_hash)
GRANT SELECT (
  id,
  auth_user_id,
  nome,
  papel,
  ativo,
  pin_reset_pendente,
  pin_expira_em,
  created_at,
  updated_at,
  updated_by
) ON public.app_users TO authenticated;

-- 2. RPC exclusiva para administradores gerarem um PIN temporário aleatório (6 dígitos)
CREATE OR REPLACE FUNCTION public.admin_reset_user_pin(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_role text;
  v_actor text;
  v_bytes bytea;
  v_num bigint;
  v_temp_pin text;
  v_pin_hash text;
BEGIN
  v_role := public.current_app_role();
  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Apenas administradores podem resetar o PIN de usuários.'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'ID do usuário é obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  -- Gera 6 dígitos criptograficamente aleatórios (000000-999999)
  v_bytes := gen_random_bytes(4);
  v_num := (get_byte(v_bytes, 0)::bigint << 24)
         + (get_byte(v_bytes, 1)::bigint << 16)
         + (get_byte(v_bytes, 2)::bigint << 8)
         +  get_byte(v_bytes, 3)::bigint;
  v_temp_pin := lpad((v_num % 1000000)::text, 6, '0');
  v_pin_hash := crypt(v_temp_pin, gen_salt('bf', 10));
  v_actor := COALESCE(NULLIF(public.current_app_user_name(), ''), 'admin');

  UPDATE public.app_users
  SET
    pin_hash = v_pin_hash,
    pin_reset_pendente = true,
    pin_expira_em = now() + interval '7 days',
    updated_by = v_actor
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN v_temp_pin;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_user_pin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_reset_user_pin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_pin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_pin(uuid) TO service_role;
