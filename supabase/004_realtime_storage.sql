-- =============================================================================
-- 004_realtime_storage.sql — Supabase Realtime e Storage (bucket cronogramas)
-- Limite de 10 MB por arquivo no bucket cronogramas.
-- Idempotente: pode ser executado múltiplas vezes sem erro.
-- =============================================================================

-- 1. Bucket de Storage para arquivos de cronogramas (privado, acesso por URL assinada)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cronogramas',
  'cronogramas',
  false,
  10485760, -- 10 MB
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'text/plain'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Políticas de RLS no Storage (bucket cronogramas)
DROP POLICY IF EXISTS p_cronogramas_storage_select ON storage.objects;
CREATE POLICY p_cronogramas_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'cronogramas' AND public.is_authenticated_app_user());

DROP POLICY IF EXISTS p_cronogramas_storage_insert ON storage.objects;
CREATE POLICY p_cronogramas_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'cronogramas' AND public.is_editor_app_user());

DROP POLICY IF EXISTS p_cronogramas_storage_update ON storage.objects;
CREATE POLICY p_cronogramas_storage_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'cronogramas' AND public.is_editor_app_user())
  WITH CHECK (bucket_id = 'cronogramas' AND public.is_editor_app_user());

DROP POLICY IF EXISTS p_cronogramas_storage_delete ON storage.objects;
CREATE POLICY p_cronogramas_storage_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'cronogramas' AND public.is_editor_app_user());

-- 2. Supabase Realtime (postgres_changes)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'sectors',
    'lab_categories',
    'labs',
    'time_slots',
    'catalog_items',
    'cronogramas',
    'cronograma_lessons',
    'bookings',
    'import_batches',
    'app_settings',
    'app_users',
    'audit_log'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL;', tbl);

    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;
