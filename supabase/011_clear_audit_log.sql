-- =============================================================================
-- 011_clear_audit_log.sql — Permissão e RPC para limpeza de auditoria por admin
-- =============================================================================

DROP POLICY IF EXISTS p_delete_audit_admin ON public.audit_log;
CREATE POLICY p_delete_audit_admin ON public.audit_log
  FOR DELETE TO authenticated
  USING (public.is_admin_app_user());

GRANT DELETE ON public.audit_log TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_audit_log_admin()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_deleted int := 0;
BEGIN
  v_role := public.current_app_role();
  IF v_role <> 'admin' THEN
    RAISE EXCEPTION 'Apenas administradores podem limpar o histórico de auditoria.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.audit_log;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.clear_audit_log_admin() TO authenticated;
