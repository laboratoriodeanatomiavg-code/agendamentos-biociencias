export type SectorId = 'anatomia' | 'biociencias' | 'odonto' | 'edfisica';

export type ShiftId = 'manha' | 'tarde' | 'noite';

export type BookingStatus = 'agendada' | 'confirmada' | 'cancelada' | 'em_verificacao';

export type AppRole = 'admin' | 'coordenador' | 'consulta';

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador',
  coordenador: 'Colaborador',
  consulta: 'Usuário',
};

export type CatalogItemType =
  | 'professor'
  | 'curso'
  | 'turma'
  | 'disciplina'
  | 'conteudo'
  | 'material'
  | 'tema';

export interface Sector {
  id: SectorId | string;
  nome: string;
  subtitulo: string;
  cor: string;
  ordem: number;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface LabCategory {
  id: string;
  sector_id: string;
  nome: string;
  cor: string;
  ordem: number;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Lab {
  id: string;
  category_id: string;
  nome: string;
  capacidade: number;
  andar: string;
  observacoes: string;
  cor: string;
  ativo: boolean;
  ordem: number;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface TimeSlot {
  id: string;
  shift: ShiftId;
  rotulo: string;
  horario: string;
  extra: boolean;
  ordem: number;
  tipo?: string;
  curso?: string;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface CatalogItem {
  id: string;
  tipo: CatalogItemType;
  sector_id: string | null;
  valor: string;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Professor {
  id: string;
  name: string;
  sector_ids?: string[];
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Discipline {
  id: string;
  name: string;
  sector_ids?: string[];
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Turma {
  id: string;
  name: string;
  sector_ids?: string[];
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface AppUserSummary {
  id: string;
  nome: string;
  papel: AppRole;
  pin_reset_pendente?: boolean;
  pin_expira_em?: string | null;
}

export interface AppUserRecord extends AppUserSummary {
  ativo: boolean;
  pin_reset_pendente?: boolean;
  pin_expira_em?: string | null;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Course {
  id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface PeriodItem {
  id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Cronograma {
  id: string;
  titulo: string;
  sector_id: string;
  disciplina: string;
  curso: string;
  professor: string;
  turma: string;
  periodo: string;
  periodo_academico: string;
  descricao: string;
  arquivo_path: string | null;
  arquivo_nome: string | null;
  arquivo_tipo: string | null;
  arquivo_tamanho: number | null;
  importado_em: string;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface CronogramaLesson {
  id: string;
  cronograma_id: string;
  ordem: number;
  data: string | null;
  slot_id: string | null;
  lab_id: string | null;
  tema: string;
  materiais: string[];
  professor: string;
  turma: string;
  disciplina: string;
  observacoes: string;
  booking_id: string | null;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface Booking {
  id: string;
  data: string;
  shift: ShiftId;
  time_slot_id: string;
  categoria: string;
  lab_id: string;
  lab_nome: string;
  disciplina: string;
  professor: string;
  curso: string;
  turma: string;
  periodo: string;
  periodo_academico: string;
  aula: string;
  tema: string;
  qtd_alunos: number;
  status: BookingStatus;
  status_presenca: 'pendente' | 'presente' | 'falta';
  observacoes: string;
  materiais: string[];
  cronograma_id: string | null;
  batch_id: string | null;
  sector_id: string;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface ImportBatch {
  id: string;
  titulo: string;
  arquivo: string;
  sector_id: string | null;
  cronograma_id: string | null;
  quantidade: number;
  importado_em: string;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface AuditLogEntry {
  id: string;
  tabela: string;
  registro_id: string;
  acao: 'INSERT' | 'UPDATE' | 'DELETE';
  actor_id: string | null;
  actor_nome: string | null;
  actor_papel: string | null;
  dados_anteriores: Record<string, unknown> | null;
  dados_novos: Record<string, unknown> | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  titulo: string;
  mensagem: string;
  lida: boolean;
  created_at: string;
}

