-- =============================================================================
-- 001_schema.sql — Schema completo, índices, triggers e RPCs transacionais
-- Idempotente: pode ser executado múltiplas vezes sem erro.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Tabelas estruturais e de usuários
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.sectors (
  id text PRIMARY KEY,
  nome text NOT NULL,
  subtitulo text NOT NULL DEFAULT '',
  cor text NOT NULL DEFAULT 'amber',
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.lab_categories (
  id text PRIMARY KEY,
  sector_id text NOT NULL REFERENCES public.sectors(id) ON DELETE CASCADE,
  nome text NOT NULL,
  cor text NOT NULL DEFAULT 'slate',
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.labs (
  id text PRIMARY KEY,
  category_id text NOT NULL REFERENCES public.lab_categories(id) ON DELETE CASCADE,
  nome text NOT NULL,
  capacidade int NOT NULL DEFAULT 30 CHECK (capacidade >= 0),
  andar text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  cor text NOT NULL DEFAULT '',
  ativo boolean NOT NULL DEFAULT true,
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.time_slots (
  id text PRIMARY KEY,
  shift text NOT NULL CHECK (shift IN ('manha', 'tarde', 'noite')),
  rotulo text NOT NULL,
  horario text NOT NULL,
  extra boolean NOT NULL DEFAULT false,
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE,
  nome text NOT NULL UNIQUE,
  papel text NOT NULL CHECK (papel IN ('admin', 'coordenador', 'consulta')),
  pin_hash text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('professor', 'curso', 'turma', 'disciplina', 'conteudo', 'material')),
  sector_id text REFERENCES public.sectors(id) ON DELETE CASCADE,
  valor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  CONSTRAINT uq_catalog_items_tipo_sector_valor UNIQUE (tipo, sector_id, valor)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_items_unique_coalesce
  ON public.catalog_items (tipo, COALESCE(sector_id, ''), valor);

CREATE TABLE IF NOT EXISTS public.cronogramas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  sector_id text NOT NULL REFERENCES public.sectors(id) ON DELETE RESTRICT,
  disciplina text NOT NULL DEFAULT '',
  curso text NOT NULL DEFAULT '',
  professor text NOT NULL DEFAULT '',
  turma text NOT NULL DEFAULT '',
  periodo text NOT NULL DEFAULT '',
  periodo_academico text NOT NULL DEFAULT '',
  descricao text NOT NULL DEFAULT '',
  arquivo_path text,
  arquivo_nome text,
  arquivo_tipo text,
  arquivo_tamanho bigint,
  importado_em timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  arquivo text NOT NULL DEFAULT '',
  sector_id text REFERENCES public.sectors(id) ON DELETE SET NULL,
  cronograma_id uuid REFERENCES public.cronogramas(id) ON DELETE SET NULL,
  quantidade int NOT NULL DEFAULT 0,
  importado_em timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data date NOT NULL,
  shift text NOT NULL CHECK (shift IN ('manha', 'tarde', 'noite')),
  time_slot_id text NOT NULL REFERENCES public.time_slots(id) ON DELETE RESTRICT,
  categoria text NOT NULL DEFAULT '',
  lab_id text NOT NULL REFERENCES public.labs(id) ON DELETE RESTRICT,
  lab_nome text NOT NULL DEFAULT '',
  disciplina text NOT NULL DEFAULT '',
  professor text NOT NULL DEFAULT '',
  curso text NOT NULL DEFAULT '',
  turma text NOT NULL DEFAULT '',
  periodo text NOT NULL DEFAULT '',
  periodo_academico text NOT NULL DEFAULT '',
  aula text NOT NULL DEFAULT '',
  tema text NOT NULL DEFAULT '',
  qtd_alunos int NOT NULL DEFAULT 0 CHECK (qtd_alunos >= 0),
  status text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada', 'confirmada', 'cancelada', 'em_verificacao')),
  observacoes text NOT NULL DEFAULT '',
  materiais text[] NOT NULL DEFAULT '{}',
  cronograma_id uuid REFERENCES public.cronogramas(id) ON DELETE SET NULL,
  batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  sector_id text NOT NULL REFERENCES public.sectors(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.cronograma_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cronograma_id uuid NOT NULL REFERENCES public.cronogramas(id) ON DELETE CASCADE,
  ordem int NOT NULL DEFAULT 1,
  data date,
  slot_id text REFERENCES public.time_slots(id) ON DELETE SET NULL,
  lab_id text REFERENCES public.labs(id) ON DELETE SET NULL,
  tema text NOT NULL DEFAULT '',
  materiais text[] NOT NULL DEFAULT '{}',
  professor text NOT NULL DEFAULT '',
  turma text NOT NULL DEFAULT '',
  disciplina text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  chave text PRIMARY KEY,
  valor jsonb NOT NULL DEFAULT 'null'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tabela text NOT NULL,
  registro_id text NOT NULL,
  acao text NOT NULL CHECK (acao IN ('INSERT', 'UPDATE', 'DELETE')),
  actor_id uuid,
  actor_nome text,
  actor_papel text,
  dados_anteriores jsonb,
  dados_novos jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

-- -----------------------------------------------------------------------------
-- 2. Índices de performance e índice único anti-conflito
-- -----------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_unique_active_slot
  ON public.bookings (data, time_slot_id, lab_id)
  WHERE status <> 'cancelada';

CREATE INDEX IF NOT EXISTS idx_bookings_data_sector
  ON public.bookings (data, sector_id);

CREATE INDEX IF NOT EXISTS idx_bookings_professor_data
  ON public.bookings (professor, data);

CREATE INDEX IF NOT EXISTS idx_bookings_cronograma_id
  ON public.bookings (cronograma_id);

CREATE INDEX IF NOT EXISTS idx_cronograma_lessons_cronograma_id
  ON public.cronograma_lessons (cronograma_id, ordem);

CREATE INDEX IF NOT EXISTS idx_catalog_items_tipo_sector
  ON public.catalog_items (tipo, sector_id);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
  ON public.audit_log (created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Funções auxiliares de sessão atual e triggers de updated_at / updated_by
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.app_users
  WHERE auth_user_id = auth.uid()
    AND ativo = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT papel
  FROM public.app_users
  WHERE auth_user_id = auth.uid()
    AND ativo = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_app_user_name()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT nome
  FROM public.app_users
  WHERE auth_user_id = auth.uid()
    AND ativo = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_actor text;
BEGIN
  v_actor := public.current_app_user_name();
  IF TG_OP = 'INSERT' THEN
    IF NEW.created_at IS NULL THEN
      NEW.created_at := now();
    END IF;
    NEW.updated_at := now();
    NEW.updated_by := COALESCE(NULLIF(v_actor, ''), NULLIF(NEW.updated_by, ''), 'sistema');
  ELSE
    NEW.updated_at := now();
    NEW.updated_by := COALESCE(NULLIF(v_actor, ''), NULLIF(NEW.updated_by, ''), OLD.updated_by, 'sistema');
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'sectors',
    'lab_categories',
    'labs',
    'time_slots',
    'app_users',
    'catalog_items',
    'cronogramas',
    'import_batches',
    'bookings',
    'cronograma_lessons',
    'app_settings',
    'audit_log'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_metadata ON public.%I;', tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_set_updated_metadata BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_metadata();',
      tbl
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Auditoria automática para agendamentos (bookings)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.audit_bookings_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_nome text;
  v_actor_papel text;
  v_record_id text;
BEGIN
  SELECT id, nome, papel
  INTO v_actor_id, v_actor_nome, v_actor_papel
  FROM public.app_users
  WHERE auth_user_id = auth.uid()
    AND ativo = true
  LIMIT 1;

  IF TG_OP = 'DELETE' THEN
    v_record_id := OLD.id::text;
    INSERT INTO public.audit_log (
      tabela, registro_id, acao, actor_id, actor_nome, actor_papel,
      dados_anteriores, dados_novos, updated_by
    ) VALUES (
      'bookings', v_record_id, 'DELETE', v_actor_id,
      COALESCE(v_actor_nome, OLD.updated_by, 'sistema'),
      v_actor_papel,
      to_jsonb(OLD), NULL,
      COALESCE(v_actor_nome, 'sistema')
    );
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    v_record_id := NEW.id::text;
    INSERT INTO public.audit_log (
      tabela, registro_id, acao, actor_id, actor_nome, actor_papel,
      dados_anteriores, dados_novos, updated_by
    ) VALUES (
      'bookings', v_record_id, 'UPDATE', v_actor_id,
      COALESCE(v_actor_nome, NEW.updated_by, 'sistema'),
      v_actor_papel,
      to_jsonb(OLD), to_jsonb(NEW),
      COALESCE(v_actor_nome, 'sistema')
    );
    RETURN NEW;
  ELSE
    v_record_id := NEW.id::text;
    INSERT INTO public.audit_log (
      tabela, registro_id, acao, actor_id, actor_nome, actor_papel,
      dados_anteriores, dados_novos, updated_by
    ) VALUES (
      'bookings', v_record_id, 'INSERT', v_actor_id,
      COALESCE(v_actor_nome, NEW.updated_by, 'sistema'),
      v_actor_papel,
      NULL, to_jsonb(NEW),
      COALESCE(v_actor_nome, 'sistema')
    );
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_bookings ON public.bookings;
CREATE TRIGGER trg_audit_bookings
  AFTER INSERT OR UPDATE OR DELETE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.audit_bookings_trigger();

-- -----------------------------------------------------------------------------
-- 5. RPCs transacionais (importação em lote, exclusão de cronograma, limpeza admin)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.import_schedule_batch(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_actor text;
  v_cronograma_id uuid;
  v_batch_id uuid;
  v_sector_id text;
  v_titulo text;
  v_arquivo text;
  v_create_bookings boolean;
  v_item jsonb;
  v_idx int := 0;
  v_data date;
  v_slot_id text;
  v_shift text;
  v_lab_id text;
  v_lab_nome text;
  v_cat_id text;
  v_item_sector text;
  v_conflict record;
  v_booking_id uuid;
  v_materiais text[];
  v_inserted_count int := 0;
  v_conflicted_count int := 0;
  v_ignored_count int := 0;
  v_inserted_items jsonb := '[]'::jsonb;
  v_conflicted_items jsonb := '[]'::jsonb;
  v_ignored_items jsonb := '[]'::jsonb;
  v_existing_cron_id text;
BEGIN
  v_role := public.current_app_role();
  IF v_role NOT IN ('admin', 'coordenador') THEN
    RAISE EXCEPTION 'Permissão insuficiente para importar cronogramas.' USING ERRCODE = '42501';
  END IF;

  v_actor := COALESCE(public.current_app_user_name(), 'sistema');
  v_sector_id := p_payload->>'sector_id';
  v_titulo := COALESCE(NULLIF(trim(p_payload->>'titulo'), ''), 'Importação de Cronograma');
  v_arquivo := COALESCE(p_payload->>'arquivo_nome', '');
  v_create_bookings := COALESCE((p_payload->>'create_bookings')::boolean, true);
  v_existing_cron_id := NULLIF(trim(p_payload->>'cronograma_id'), '');

  IF v_existing_cron_id IS NOT NULL THEN
    v_cronograma_id := v_existing_cron_id::uuid;
  ELSIF COALESCE((p_payload->>'create_cronograma')::boolean, true) THEN
    INSERT INTO public.cronogramas (
      titulo, sector_id, disciplina, curso, professor, turma,
      periodo, periodo_academico, descricao,
      arquivo_path, arquivo_nome, arquivo_tipo, arquivo_tamanho, updated_by
    ) VALUES (
      v_titulo,
      v_sector_id,
      COALESCE(p_payload->>'disciplina', ''),
      COALESCE(p_payload->>'curso', ''),
      COALESCE(p_payload->>'professor', ''),
      COALESCE(p_payload->>'turma', ''),
      COALESCE(p_payload->>'periodo', ''),
      COALESCE(p_payload->>'periodo_academico', ''),
      COALESCE(p_payload->>'descricao', ''),
      NULLIF(p_payload->>'arquivo_path', ''),
      NULLIF(p_payload->>'arquivo_nome', ''),
      NULLIF(p_payload->>'arquivo_tipo', ''),
      NULLIF(p_payload->>'arquivo_tamanho', '')::bigint,
      v_actor
    )
    RETURNING id INTO v_cronograma_id;
  END IF;

  INSERT INTO public.import_batches (
    titulo, arquivo, sector_id, cronograma_id, quantidade, updated_by
  ) VALUES (
    v_titulo, v_arquivo, v_sector_id, v_cronograma_id, 0, v_actor
  )
  RETURNING id INTO v_batch_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'items', '[]'::jsonb))
  LOOP
    v_idx := v_idx + 1;
    v_booking_id := NULL;

    -- Parse materiais text[]
    SELECT COALESCE(array_agg(elem), '{}'::text[])
    INTO v_materiais
    FROM jsonb_array_elements_text(COALESCE(v_item->'materiais', '[]'::jsonb)) AS elem
    WHERE trim(elem) <> '';

    -- Validate date, slot, lab when booking creation is requested
    BEGIN
      v_data := NULLIF(trim(v_item->>'data'), '')::date;
    EXCEPTION WHEN others THEN
      v_data := NULL;
    END;

    v_slot_id := NULLIF(trim(v_item->>'time_slot_id'), '');
    v_lab_id := NULLIF(trim(v_item->>'lab_id'), '');

    IF v_create_bookings AND (v_data IS NULL OR v_slot_id IS NULL OR v_lab_id IS NULL) THEN
      v_ignored_count := v_ignored_count + 1;
      v_ignored_items := v_ignored_items || jsonb_build_object(
        'index', v_idx,
        'motivo', 'Data, horário ou laboratório ausente/inválido.',
        'tema', COALESCE(v_item->>'tema', ''),
        'data', v_item->>'data'
      );

      IF v_cronograma_id IS NOT NULL THEN
        INSERT INTO public.cronograma_lessons (
          cronograma_id, ordem, data, slot_id, lab_id, tema, materiais,
          professor, turma, disciplina, observacoes, booking_id, updated_by
        ) VALUES (
          v_cronograma_id, COALESCE((v_item->>'ordem')::int, v_idx), v_data, v_slot_id, v_lab_id,
          COALESCE(v_item->>'tema', ''), v_materiais,
          COALESCE(v_item->>'professor', ''), COALESCE(v_item->>'turma', ''),
          COALESCE(v_item->>'disciplina', ''), COALESCE(v_item->>'observacoes', ''),
          NULL, v_actor
        );
      END IF;
      CONTINUE;
    END IF;

    IF v_create_bookings THEN
      SELECT ts.shift INTO v_shift FROM public.time_slots ts WHERE ts.id = v_slot_id;
      SELECT l.nome, l.category_id, lc.sector_id
      INTO v_lab_nome, v_cat_id, v_item_sector
      FROM public.labs l
      JOIN public.lab_categories lc ON lc.id = l.category_id
      WHERE l.id = v_lab_id AND l.ativo = true;

      IF v_shift IS NULL OR v_lab_nome IS NULL THEN
        v_ignored_count := v_ignored_count + 1;
        v_ignored_items := v_ignored_items || jsonb_build_object(
          'index', v_idx,
          'motivo', 'Horário ou laboratório inativo/não encontrado.',
          'tema', COALESCE(v_item->>'tema', ''),
          'data', v_data::text
        );
        CONTINUE;
      END IF;

      SELECT b.id, b.professor, b.turma, b.disciplina
      INTO v_conflict
      FROM public.bookings b
      WHERE b.data = v_data
        AND b.time_slot_id = v_slot_id
        AND b.lab_id = v_lab_id
        AND b.status <> 'cancelada'
      LIMIT 1;

      IF v_conflict.id IS NOT NULL THEN
        v_conflicted_count := v_conflicted_count + 1;
        v_conflicted_items := v_conflicted_items || jsonb_build_object(
          'index', v_idx,
          'data', v_data::text,
          'time_slot_id', v_slot_id,
          'lab_id', v_lab_id,
          'lab_nome', v_lab_nome,
          'tema', COALESCE(v_item->>'tema', ''),
          'ocupado_por', trim(COALESCE(v_conflict.professor, '') || CASE WHEN COALESCE(v_conflict.turma, '') <> '' THEN ' · ' || v_conflict.turma ELSE '' END),
          'disciplina_existente', COALESCE(v_conflict.disciplina, '')
        );

        IF v_cronograma_id IS NOT NULL THEN
          INSERT INTO public.cronograma_lessons (
            cronograma_id, ordem, data, slot_id, lab_id, tema, materiais,
            professor, turma, disciplina, observacoes, booking_id, updated_by
          ) VALUES (
            v_cronograma_id, COALESCE((v_item->>'ordem')::int, v_idx), v_data, v_slot_id, v_lab_id,
            COALESCE(v_item->>'tema', ''), v_materiais,
            COALESCE(v_item->>'professor', ''), COALESCE(v_item->>'turma', ''),
            COALESCE(v_item->>'disciplina', ''), COALESCE(v_item->>'observacoes', ''),
            NULL, v_actor
          );
        END IF;
        CONTINUE;
      END IF;

      BEGIN
        INSERT INTO public.bookings (
          data, shift, time_slot_id, categoria, lab_id, lab_nome,
          disciplina, professor, curso, turma, periodo, periodo_academico,
          aula, tema, qtd_alunos, status, observacoes, materiais,
          cronograma_id, batch_id, sector_id, updated_by
        ) VALUES (
          v_data,
          v_shift,
          v_slot_id,
          v_cat_id,
          v_lab_id,
          v_lab_nome,
          COALESCE(v_item->>'disciplina', ''),
          COALESCE(v_item->>'professor', ''),
          COALESCE(v_item->>'curso', ''),
          COALESCE(v_item->>'turma', ''),
          COALESCE(v_item->>'periodo', ''),
          COALESCE(v_item->>'periodo_academico', ''),
          COALESCE(v_item->>'aula', v_item->>'tema', ''),
          COALESCE(v_item->>'tema', v_item->>'aula', ''),
          GREATEST(0, COALESCE((v_item->>'qtd_alunos')::int, 0)),
          CASE
            WHEN (v_item->>'status') IN ('agendada', 'confirmada', 'cancelada', 'em_verificacao')
            THEN v_item->>'status'
            ELSE 'agendada'
          END,
          COALESCE(v_item->>'observacoes', ''),
          v_materiais,
          v_cronograma_id,
          v_batch_id,
          COALESCE(v_item_sector, v_sector_id),
          v_actor
        )
        RETURNING id INTO v_booking_id;

        v_inserted_count := v_inserted_count + 1;
        v_inserted_items := v_inserted_items || jsonb_build_object(
          'index', v_idx,
          'booking_id', v_booking_id,
          'data', v_data::text,
          'lab_nome', v_lab_nome,
          'tema', COALESCE(v_item->>'tema', '')
        );
      EXCEPTION WHEN unique_violation THEN
        v_conflicted_count := v_conflicted_count + 1;
        v_conflicted_items := v_conflicted_items || jsonb_build_object(
          'index', v_idx,
          'data', v_data::text,
          'time_slot_id', v_slot_id,
          'lab_id', v_lab_id,
          'lab_nome', v_lab_nome,
          'tema', COALESCE(v_item->>'tema', ''),
          'ocupado_por', 'Conflito concorrente no mesmo horário'
        );
      END;
    END IF;

    IF v_cronograma_id IS NOT NULL THEN
      INSERT INTO public.cronograma_lessons (
        cronograma_id, ordem, data, slot_id, lab_id, tema, materiais,
        professor, turma, disciplina, observacoes, booking_id, updated_by
      ) VALUES (
        v_cronograma_id, COALESCE((v_item->>'ordem')::int, v_idx), v_data, v_slot_id, v_lab_id,
        COALESCE(v_item->>'tema', ''), v_materiais,
        COALESCE(v_item->>'professor', ''), COALESCE(v_item->>'turma', ''),
        COALESCE(v_item->>'disciplina', ''), COALESCE(v_item->>'observacoes', ''),
        v_booking_id, v_actor
      );
    END IF;
  END LOOP;

  UPDATE public.import_batches
  SET quantidade = v_inserted_count
  WHERE id = v_batch_id;

  RETURN jsonb_build_object(
    'batch_id', v_batch_id,
    'cronograma_id', v_cronograma_id,
    'inserted_count', v_inserted_count,
    'conflicted_count', v_conflicted_count,
    'ignored_count', v_ignored_count,
    'inserted_items', v_inserted_items,
    'conflicted_items', v_conflicted_items,
    'ignored_items', v_ignored_items
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_cronograma_with_options(
  p_cronograma_id uuid,
  p_delete_bookings boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_arquivo_path text;
  v_deleted_bookings int := 0;
BEGIN
  v_role := public.current_app_role();
  IF v_role NOT IN ('admin', 'coordenador') THEN
    RAISE EXCEPTION 'Permissão insuficiente para excluir cronograma.' USING ERRCODE = '42501';
  END IF;

  SELECT arquivo_path
  INTO v_arquivo_path
  FROM public.cronogramas
  WHERE id = p_cronograma_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cronograma não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF p_delete_bookings THEN
    DELETE FROM public.bookings
    WHERE cronograma_id = p_cronograma_id;
    GET DIAGNOSTICS v_deleted_bookings = ROW_COUNT;
  END IF;

  DELETE FROM public.cronogramas
  WHERE id = p_cronograma_id;

  RETURN jsonb_build_object(
    'cronograma_id', p_cronograma_id,
    'arquivo_path', v_arquivo_path,
    'deleted_bookings', v_deleted_bookings
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_bookings_admin(
  p_sector_id text DEFAULT NULL,
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL
)
RETURNS int
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_deleted int := 0;
BEGIN
  v_role := public.current_app_role();
  IF v_role <> 'admin' THEN
    RAISE EXCEPTION 'Apenas administradores podem limpar agendamentos.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.bookings
  WHERE (p_sector_id IS NULL OR sector_id = p_sector_id)
    AND (p_start_date IS NULL OR data >= p_start_date)
    AND (p_end_date IS NULL OR data <= p_end_date);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
