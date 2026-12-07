-- =============================================================================
-- 010_turmas.sql — Criação das tabelas turmas e turma_sectors, RLS e políticas
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.turmas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.turma_sectors (
  turma_id uuid NOT NULL REFERENCES public.turmas(id) ON DELETE CASCADE,
  sector_id text NOT NULL REFERENCES public.sectors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (turma_id, sector_id)
);

CREATE INDEX IF NOT EXISTS idx_turma_sectors_sector_id ON public.turma_sectors(sector_id);

ALTER TABLE public.turmas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turma_sectors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_turmas_select ON public.turmas;
DROP POLICY IF EXISTS p_turmas_modify ON public.turmas;
DROP POLICY IF EXISTS p_turma_sectors_select ON public.turma_sectors;
DROP POLICY IF EXISTS p_turma_sectors_modify ON public.turma_sectors;

CREATE POLICY p_turmas_select ON public.turmas
  FOR SELECT
  USING (true);

CREATE POLICY p_turma_sectors_select ON public.turma_sectors
  FOR SELECT
  USING (true);

CREATE POLICY p_turmas_modify ON public.turmas
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.app_users au
      WHERE au.auth_user_id = auth.uid()
        AND au.ativo = true
        AND au.papel IN ('admin', 'coordenador')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.app_users au
      WHERE au.auth_user_id = auth.uid()
        AND au.ativo = true
        AND au.papel IN ('admin', 'coordenador')
    )
  );

CREATE POLICY p_turma_sectors_modify ON public.turma_sectors
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.app_users au
      WHERE au.auth_user_id = auth.uid()
        AND au.ativo = true
        AND au.papel IN ('admin', 'coordenador')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.app_users au
      WHERE au.auth_user_id = auth.uid()
        AND au.ativo = true
        AND au.papel IN ('admin', 'coordenador')
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.turmas TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.turma_sectors TO anon, authenticated, service_role;
