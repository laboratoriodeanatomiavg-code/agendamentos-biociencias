-- =============================================================================
-- 002_rls.sql — Row Level Security (RLS) e políticas por papel
-- Papéis: admin | coordenador | consulta
-- Idempotente: pode ser executado múltiplas vezes sem erro.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_authenticated_app_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() IN ('admin', 'coordenador', 'consulta'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_editor_app_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() IN ('admin', 'coordenador'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin_app_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = 'admin', false);
$$;

-- Habilitar RLS em TODAS as tabelas
ALTER TABLE public.sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cronogramas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cronograma_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- Estrutura física: leitura para qualquer usuário autenticado; escrita para admin/coordenador
-- -----------------------------------------------------------------------------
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
    'import_batches',
    'bookings',
    'cronograma_lessons'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS p_select_authenticated ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY p_select_authenticated ON public.%I FOR SELECT TO authenticated USING (public.is_authenticated_app_user());',
      tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS p_insert_editor ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY p_insert_editor ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_editor_app_user());',
      tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS p_update_editor ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY p_update_editor ON public.%I FOR UPDATE TO authenticated USING (public.is_editor_app_user()) WITH CHECK (public.is_editor_app_user());',
      tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS p_delete_editor ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY p_delete_editor ON public.%I FOR DELETE TO authenticated USING (public.is_editor_app_user());',
      tbl
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- app_settings: leitura para qualquer autenticado; escrita somente admin
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS p_select_authenticated ON public.app_settings;
CREATE POLICY p_select_authenticated ON public.app_settings
  FOR SELECT TO authenticated
  USING (public.is_authenticated_app_user());

DROP POLICY IF EXISTS p_insert_admin ON public.app_settings;
CREATE POLICY p_insert_admin ON public.app_settings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_app_user());

DROP POLICY IF EXISTS p_update_admin ON public.app_settings;
CREATE POLICY p_update_admin ON public.app_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin_app_user())
  WITH CHECK (public.is_admin_app_user());

DROP POLICY IF EXISTS p_delete_admin ON public.app_settings;
CREATE POLICY p_delete_admin ON public.app_settings
  FOR DELETE TO authenticated
  USING (public.is_admin_app_user());

-- -----------------------------------------------------------------------------
-- app_users: admin vê todos; usuário comum vê apenas o próprio registro (sem listar pin_hash publicamente)
-- Escrita somente admin (cadastro inicial e troca de PIN ocorrem via API serverless)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS p_select_app_users ON public.app_users;
CREATE POLICY p_select_app_users ON public.app_users
  FOR SELECT TO authenticated
  USING (public.is_admin_app_user() OR auth_user_id = auth.uid());

DROP POLICY IF EXISTS p_insert_admin ON public.app_users;
CREATE POLICY p_insert_admin ON public.app_users
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_app_user());

DROP POLICY IF EXISTS p_update_admin ON public.app_users;
CREATE POLICY p_update_admin ON public.app_users
  FOR UPDATE TO authenticated
  USING (public.is_admin_app_user())
  WITH CHECK (public.is_admin_app_user());

DROP POLICY IF EXISTS p_delete_admin ON public.app_users;
CREATE POLICY p_delete_admin ON public.app_users
  FOR DELETE TO authenticated
  USING (public.is_admin_app_user());

-- -----------------------------------------------------------------------------
-- audit_log: leitura exclusiva do admin; gravação apenas via trigger SECURITY DEFINER
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS p_select_audit_admin ON public.audit_log;
CREATE POLICY p_select_audit_admin ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin_app_user());

-- -----------------------------------------------------------------------------
-- waitlist: leitura e inserção para autenticados; edição/exclusão para editores (admin/coordenador)
-- -----------------------------------------------------------------------------
ALTER TABLE public.waitlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_select_authenticated ON public.waitlist;
CREATE POLICY p_select_authenticated ON public.waitlist
  FOR SELECT TO authenticated
  USING (public.is_authenticated_app_user());

DROP POLICY IF EXISTS p_insert_authenticated ON public.waitlist;
CREATE POLICY p_insert_authenticated ON public.waitlist
  FOR INSERT TO authenticated
  WITH CHECK (public.is_authenticated_app_user());

DROP POLICY IF EXISTS p_update_editor ON public.waitlist;
CREATE POLICY p_update_editor ON public.waitlist
  FOR UPDATE TO authenticated
  USING (public.is_editor_app_user())
  WITH CHECK (public.is_editor_app_user());

DROP POLICY IF EXISTS p_delete_editor ON public.waitlist;
CREATE POLICY p_delete_editor ON public.waitlist
  FOR DELETE TO authenticated
  USING (public.is_editor_app_user());

-- -----------------------------------------------------------------------------
-- Permissões explícitas de schema e tabelas (garante acesso correto de service_role e authenticated)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.sectors,
  public.lab_categories,
  public.labs,
  public.time_slots,
  public.catalog_items,
  public.cronogramas,
  public.import_batches,
  public.bookings,
  public.waitlist,
  public.cronograma_lessons,
  public.app_settings
TO authenticated;

GRANT SELECT (id, auth_user_id, nome, papel, ativo, pin_reset_pendente, pin_expira_em, created_at, updated_at, updated_by)
  ON public.app_users TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.app_users TO authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

