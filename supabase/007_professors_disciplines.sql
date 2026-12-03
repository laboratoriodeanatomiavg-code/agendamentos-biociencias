-- =============================================================================
-- 007_professors_disciplines.sql — Criação das tabelas professors e disciplines,
-- ativação de RLS, políticas de segurança, índices e atualização da tabela labs.
-- =============================================================================

-- 1. Criar a tabela professors
CREATE TABLE IF NOT EXISTS public.professors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sector_id text REFERENCES public.sectors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  CONSTRAINT uq_professors_name_sector UNIQUE (name, sector_id)
);

-- 2. Criar a tabela disciplines
CREATE TABLE IF NOT EXISTS public.disciplines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sector_id text REFERENCES public.sectors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  CONSTRAINT uq_disciplines_name_sector UNIQUE (name, sector_id)
);

-- 3. Adicionar coluna sector_id na tabela labs existente para otimizar filtros diretos por setor
ALTER TABLE public.labs 
  ADD COLUMN IF NOT EXISTS sector_id text REFERENCES public.sectors(id) ON DELETE SET NULL;

-- Sincronizar sector_id em labs com base na categoria
UPDATE public.labs l
SET sector_id = c.sector_id
FROM public.lab_categories c
WHERE l.category_id = c.id AND l.sector_id IS NULL;

-- 4. Ativar RLS (Row Level Security) nas tabelas
ALTER TABLE public.professors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disciplines ENABLE ROW LEVEL SECURITY;

-- 5. Criar índices nas colunas sector_id para melhor performance
CREATE INDEX IF NOT EXISTS idx_professors_sector_id ON public.professors(sector_id);
CREATE INDEX IF NOT EXISTS idx_disciplines_sector_id ON public.disciplines(sector_id);
CREATE INDEX IF NOT EXISTS idx_labs_sector_id ON public.labs(sector_id);

-- 6. Políticas de RLS
DROP POLICY IF EXISTS p_professors_select ON public.professors;
DROP POLICY IF EXISTS p_professors_modify ON public.professors;
DROP POLICY IF EXISTS p_disciplines_select ON public.disciplines;
DROP POLICY IF EXISTS p_disciplines_modify ON public.disciplines;

-- Leitura permitida para todos
CREATE POLICY p_professors_select ON public.professors
  FOR SELECT
  USING (true);

CREATE POLICY p_disciplines_select ON public.disciplines
  FOR SELECT
  USING (true);

-- Escrita/Modificação restrita a administradores e coordenadores em app_users
CREATE POLICY p_professors_modify ON public.professors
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

CREATE POLICY p_disciplines_modify ON public.disciplines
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

-- Conceder permissões para os papéis do PostgREST
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professors TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.disciplines TO anon, authenticated, service_role;
