-- =============================================================================
-- 003_seed.sql — Carga inicial EXCLUSIVA da estrutura física
-- (setores, categorias, laboratórios e turnos/horários) e configuração padrão.
-- NÃO cria agendamentos, cronogramas, professores, disciplinas ou turmas de exemplo.
-- Idempotente: pode ser executado múltiplas vezes sem erro.
-- =============================================================================

-- 1. Setores
INSERT INTO public.sectors (id, nome, subtitulo, cor, ordem, updated_by)
VALUES
  ('anatomia', 'Anatomia Humana', '3º Subsolo', 'purple', 1, 'seed'),
  ('biociencias', 'Biociências', '3º Subsolo + 3º Andar', 'blue', 2, 'seed'),
  ('odonto', 'Odontologia', '3º Subsolo + 4º Andar', 'fuchsia', 3, 'seed'),
  ('edfisica', 'Educação Física', '11º Andar', 'orange', 4, 'seed')
ON CONFLICT (id) DO NOTHING;

-- 2. Categorias de Laboratórios
INSERT INTO public.lab_categories (id, sector_id, nome, cor, ordem, updated_by)
VALUES
  ('cat-anatomia', 'anatomia', 'ANATOMIA', 'purple', 1, 'seed'),
  ('cat-biociencias-subsolo', 'biociencias', 'BIOCIÊNCIAS 3º SUBSOLO', 'cyan', 2, 'seed'),
  ('cat-biociencias-3andar', 'biociencias', 'BIOCIÊNCIAS 3º ANDAR', 'blue', 3, 'seed'),
  ('cat-odonto-subsolo', 'odonto', 'ODONTO 3º SUBSOLO', 'fuchsia', 4, 'seed'),
  ('cat-odonto-4andar', 'odonto', 'ODONTO 4º ANDAR', 'violet', 5, 'seed'),
  ('cat-edfisica-11andar', 'edfisica', 'EDUCAÇÃO FÍSICA 11º ANDAR', 'orange', 6, 'seed')
ON CONFLICT (id) DO NOTHING;

-- 3. Laboratórios
INSERT INTO public.labs (id, category_id, nome, capacidade, andar, observacoes, cor, ativo, ordem, updated_by)
VALUES
  -- Anatomia (3º Subsolo)
  ('anat-1', 'cat-anatomia', 'Anatomia 1', 36, '3º Subsolo', '', 'purple', true, 1, 'seed'),
  ('anat-2', 'cat-anatomia', 'Anatomia 2', 36, '3º Subsolo', '', 'purple', true, 2, 'seed'),
  ('anat-3', 'cat-anatomia', 'Anatomia 3', 36, '3º Subsolo', '', 'purple', true, 3, 'seed'),
  ('anat-4', 'cat-anatomia', 'Anatomia 4', 36, '3º Subsolo', '', 'purple', true, 4, 'seed'),
  ('anat-5', 'cat-anatomia', 'Anatomia 5', 36, '3º Subsolo', '', 'purple', true, 5, 'seed'),
  ('anat-6', 'cat-anatomia', 'Anatomia 6', 36, '3º Subsolo', '', 'purple', true, 6, 'seed'),
  ('anat-7', 'cat-anatomia', 'Anatomia 7', 36, '3º Subsolo', '', 'purple', true, 7, 'seed'),

  -- Biociências 3º Subsolo
  ('bio-sub-cozinha', 'cat-biociencias-subsolo', 'Cozinha Experimental', 30, '3º Subsolo', '', 'cyan', true, 8, 'seed'),
  ('bio-sub-quimica', 'cat-biociencias-subsolo', 'Química', 30, '3º Subsolo', '', 'cyan', true, 9, 'seed'),
  ('bio-sub-bioquimica', 'cat-biociencias-subsolo', 'Bioquímica', 30, '3º Subsolo', '', 'cyan', true, 10, 'seed'),

  -- Biociências 3º Andar
  ('bio-3a-videomicro', 'cat-biociencias-3andar', 'Vídeo Microscopia', 30, '3º Andar', '', 'blue', true, 11, 'seed'),
  ('bio-3a-microscopia', 'cat-biociencias-3andar', 'Microscopia', 30, '3º Andar', '', 'blue', true, 12, 'seed'),
  ('bio-3a-biolmol', 'cat-biociencias-3andar', 'Biologia Molecular', 28, '3º Andar', '', 'blue', true, 13, 'seed'),
  ('bio-3a-analises', 'cat-biociencias-3andar', 'Análises Clínicas', 30, '3º Andar', '', 'blue', true, 14, 'seed'),
  ('bio-3a-bromatologia', 'cat-biociencias-3andar', 'Bromatologia', 28, '3º Andar', '', 'blue', true, 15, 'seed'),
  ('bio-3a-estetica1', 'cat-biociencias-3andar', 'Estética 1', 25, '3º Andar', '', 'blue', true, 16, 'seed'),
  ('bio-3a-estetica2', 'cat-biociencias-3andar', 'Estética 2', 25, '3º Andar', '', 'blue', true, 17, 'seed'),
  ('bio-3a-anat1', 'cat-biociencias-3andar', 'Anatomia 1', 35, '3º Andar', '', 'blue', true, 18, 'seed'),
  ('bio-3a-anat2', 'cat-biociencias-3andar', 'Anatomia 2', 35, '3º Andar', '', 'blue', true, 19, 'seed'),
  ('bio-3a-radiologia', 'cat-biociencias-3andar', 'Radiologia', 25, '3º Andar', '', 'blue', true, 20, 'seed'),
  ('bio-3a-simul12', 'cat-biociencias-3andar', 'Simulação 12', 30, '3º Andar', '', 'blue', true, 21, 'seed'),
  ('bio-3a-simul13', 'cat-biociencias-3andar', 'Simulação 13', 30, '3º Andar', '', 'blue', true, 22, 'seed'),

  -- Odontologia 3º Subsolo
  ('odont-sub-1', 'cat-odonto-subsolo', 'Dentística 1', 25, '3º Subsolo', '', 'fuchsia', true, 23, 'seed'),
  ('odont-sub-2', 'cat-odonto-subsolo', 'Dentística 2', 25, '3º Subsolo', '', 'fuchsia', true, 24, 'seed'),
  ('odont-sub-3', 'cat-odonto-subsolo', 'Dentística 3', 25, '3º Subsolo', '', 'fuchsia', true, 25, 'seed'),
  ('odont-sub-4', 'cat-odonto-subsolo', 'Dentística 4', 25, '3º Subsolo', '', 'fuchsia', true, 26, 'seed'),
  ('odont-sub-5', 'cat-odonto-subsolo', 'Dentística 5', 25, '3º Subsolo', '', 'fuchsia', true, 27, 'seed'),
  ('odont-sub-6', 'cat-odonto-subsolo', 'Dentística 6', 25, '3º Subsolo', '', 'fuchsia', true, 28, 'seed'),

  -- Odontologia 4º Andar
  ('odont-4a-fisica1', 'cat-odonto-4andar', 'Física 1', 30, '4º Andar', '', 'violet', true, 29, 'seed'),
  ('odont-4a-fisica2', 'cat-odonto-4andar', 'Física 2', 30, '4º Andar', '', 'violet', true, 30, 'seed'),

  -- Educação Física 11º Andar
  ('edfis-11a-quadra1', 'cat-edfisica-11andar', 'Quadra 1', 40, '11º Andar', '', 'orange', true, 31, 'seed'),
  ('edfis-11a-quadra2', 'cat-edfisica-11andar', 'Quadra 2', 40, '11º Andar', '', 'orange', true, 32, 'seed'),
  ('edfis-11a-quadra3', 'cat-edfisica-11andar', 'Quadra 3', 40, '11º Andar', '', 'orange', true, 33, 'seed')
ON CONFLICT (id) DO NOTHING;

-- 4. Turnos / Horários
INSERT INTO public.time_slots (id, shift, rotulo, horario, extra, ordem, tipo, curso, updated_by)
VALUES
  ('slot-manha-0800', 'manha', '8:00', '8:00', false, 1, 'aula', NULL, 'seed'),
  ('slot-manha-1200', 'manha', 'Extra — 12:00', '12:00', true, 2, 'aula', NULL, 'seed'),
  ('slot-tarde-1400', 'tarde', '14:00', '14:00', false, 3, 'aula', NULL, 'seed'),
  ('slot-noite-1900', 'noite', '19:00', '19:00', false, 4, 'aula', NULL, 'seed'),
  ('slot-noite-1800', 'noite', 'Extra — 18:00', '18:00', true, 5, 'aula', NULL, 'seed'),
  ('slot-estudo-medicina-1', 'manha', '11:30 às 13:30', '11:30 - 13:30', true, 10, 'monitoria', 'Medicina', 'seed'),
  ('slot-estudo-odonto-1', 'tarde', '13:00 às 17:00', '13:00 - 17:00', true, 11, 'monitoria', 'Odontologia', 'seed'),
  ('slot-estudo-medicina-2', 'tarde', '17:00 às 18:30', '17:00 - 18:30', true, 12, 'monitoria', 'Medicina', 'seed')
ON CONFLICT (id) DO UPDATE 
SET tipo = EXCLUDED.tipo, curso = EXCLUDED.curso, rotulo = EXCLUDED.rotulo, horario = EXCLUDED.horario;

-- 5. Configuração inicial (preserva alterações existentes do admin)
INSERT INTO public.app_settings (chave, valor, updated_by)
VALUES
  ('auto_reallocate', 'false'::jsonb, 'seed')
ON CONFLICT (chave) DO NOTHING;
