-- 006_storage_delete_trigger.sql — Trigger para remoção automática de arquivos no Storage do Supabase ao excluir cronogramas
-- Este script configura a extensão pg_net, o Supabase Vault para armazenar a Service Role Key com segurança,
-- a função PL/pgSQL com SECURITY DEFINER e o trigger AFTER DELETE na tabela cronogramas.

-- 1. Habilitar a extensão pg_net (se ainda não estiver habilitada)
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 2. Armazenar a URL do projeto e a SERVICE_ROLE_KEY no Supabase Vault
-- IMPORTANTE: Substitua pelos valores reais do seu projeto no Editor SQL do Supabase.
-- As novas chaves secretas começam com 'sb_secret_...'.
-- Exemplo:
-- SELECT vault.create_secret('https://seu-projeto.supabase.co', 'project_url');
-- SELECT vault.create_secret('sb_secret_sua_chave_aqui', 'service_role_key');

-- 3. Criar a função do gatilho para apagar o arquivo no bucket 'cronogramas'
CREATE OR REPLACE FUNCTION public.delete_cronograma_storage_file()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_url text;
  v_service_role_key text;
  v_arquivo_path text;
BEGIN
  v_arquivo_path := OLD.arquivo_path;

  -- Se não houver arquivo associado, encerra sem fazer nada
  IF v_arquivo_path IS NULL OR v_arquivo_path = '' THEN
    RETURN OLD;
  END IF;

  -- Obter credenciais seguras do Supabase Vault
  SELECT decrypted_secret INTO v_project_url 
  FROM vault.decrypted_secrets 
  WHERE name = 'project_url';

  SELECT decrypted_secret INTO v_service_role_key 
  FROM vault.decrypted_secrets 
  WHERE name = 'service_role_key';

  -- Se os segredos não estiverem configurados no Vault, aborta silenciosamente
  IF v_project_url IS NULL OR v_service_role_key IS NULL THEN
    RETURN OLD;
  END IF;

  -- Fazer requisição HTTP POST assíncrona para a API do Storage do Supabase usando a nova chave sb_secret_ no cabeçalho apikey
  PERFORM net.http_post(
    url := v_project_url || '/storage/v1/object/cronogramas',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_service_role_key
    ),
    body := jsonb_build_object(
      'prefixes', jsonb_build_array(v_arquivo_path)
    )
  );

  RETURN OLD;
END;
$$;

-- 4. Criar o Trigger AFTER DELETE na tabela public.cronogramas
DROP TRIGGER IF EXISTS trigger_delete_cronograma_storage ON public.cronogramas;

CREATE TRIGGER trigger_delete_cronograma_storage
  AFTER DELETE ON public.cronogramas
  FOR EACH ROW
  EXECUTE FUNCTION public.delete_cronograma_storage_file();
