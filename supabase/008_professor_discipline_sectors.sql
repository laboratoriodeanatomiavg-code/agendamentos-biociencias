-- =============================================================================
-- 008_professor_discipline_sectors.sql — Tabelas de ligação professor_sectors e discipline_sectors
-- =============================================================================

-- 1. Remover coluna sector_id antiga das tabelas professors e disciplines (se existir)
ALTER TABLE public.professors DROP COLUMN IF EXISTS sector_id;
ALTER TABLE public.disciplines DROP COLUMN IF EXISTS sector_id;

-- 2. Criar tabela de ligação professor_sectors
CREATE TABLE IF NOT EXISTS public.professor_sectors (
  professor_id uuid NOT NULL REFERENCES public.professors(id) ON DELETE CASCADE,
  sector_id text NOT NULL REFERENCES public.sectors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (professor_id, sector_id)
);

-- 3. Criar tabela de ligação discipline_sectors
CREATE TABLE IF NOT EXISTS public.discipline_sectors (
  discipline_id uuid NOT NULL REFERENCES public.disciplines(id) ON DELETE CASCADE,
  sector_id text NOT NULL REFERENCES public.sectors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (discipline_id, sector_id)
);

-- 4. Criar índices para otimização de buscas por setor
CREATE INDEX IF NOT EXISTS idx_professor_sectors_sector_id ON public.professor_sectors(sector_id);
CREATE INDEX IF NOT EXISTS idx_discipline_sectors_sector_id ON public.discipline_sectors(sector_id);

-- 5. Ativar RLS (Row Level Security)
ALTER TABLE public.professor_sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discipline_sectors ENABLE ROW LEVEL SECURITY;

-- 6. Políticas de RLS
DROP POLICY IF EXISTS p_professor_sectors_select ON public.professor_sectors;
DROP POLICY IF EXISTS p_professor_sectors_modify ON public.professor_sectors;
DROP POLICY IF EXISTS p_discipline_sectors_select ON public.discipline_sectors;
DROP POLICY IF EXISTS p_discipline_sectors_modify ON public.discipline_sectors;

CREATE POLICY p_professor_sectors_select ON public.professor_sectors
  FOR SELECT
  USING (true);

CREATE POLICY p_discipline_sectors_select ON public.discipline_sectors
  FOR SELECT
  USING (true);

CREATE POLICY p_professor_sectors_modify ON public.professor_sectors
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

CREATE POLICY p_discipline_sectors_modify ON public.discipline_sectors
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

-- 7. Conceder permissões
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professor_sectors TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discipline_sectors TO anon, authenticated, service_role;
