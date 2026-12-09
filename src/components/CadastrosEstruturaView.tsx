import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Edit2,
  FolderKanban,
  Layers,
  Plus,
  Trash2,
  FlaskConical,
  GraduationCap,
  BookOpen,
  Users,
  Terminal,
  Clock,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { LabCategory, Sector, Lab, Professor, Discipline, Turma, TimeSlot, ShiftId } from '../types';
import { useToast } from './ToastProvider';
import { getColorTheme, getLabFixedColor } from '../utils/colorPalette';

interface CadastrosEstruturaViewProps {
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  professors: Professor[];
  disciplines: Discipline[];
  turmas: Turma[];
  actorName: string;
  onRefreshAll: () => Promise<void>;
  onSaveLab: (input: { nome: string; andar: string; capacidade: number; category_id: string; cor?: string; observacoes?: string; ativo?: boolean }, existingId?: string) => Promise<Lab>;
  onDeleteLab: (id: string) => Promise<void>;
  onSaveProfessor: (input: { name: string; sector_ids?: string[] }, existingId?: string) => Promise<Professor>;
  onDeleteProfessor: (id: string) => Promise<void>;
  onSaveDiscipline: (input: { name: string; sector_ids?: string[] }, existingId?: string) => Promise<Discipline>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onSaveTurma: (input: { name: string; sector_ids?: string[] }, existingId?: string) => Promise<Turma>;
  onDeleteTurma: (id: string) => Promise<void>;
  onSaveTimeSlot: (input: { shift: ShiftId; rotulo: string; horario: string; extra: boolean; tipo: string; curso: string }, existingId?: string) => Promise<TimeSlot>;
  onDeleteTimeSlot: (id: string) => Promise<void>;
}

type SectionKey = 'sectors' | 'categories' | 'labs' | 'professors' | 'disciplines' | 'turmas' | 'timeSlots';

export function CadastrosEstruturaView({
  sectors,
  categories,
  labs,
  timeSlots,
  professors,
  disciplines,
  turmas,
  actorName,
  onRefreshAll,
  onSaveLab,
  onDeleteLab,
  onSaveProfessor,
  onDeleteProfessor,
  onSaveDiscipline,
  onDeleteDiscipline,
  onSaveTurma,
  onDeleteTurma,
  onSaveTimeSlot,
  onDeleteTimeSlot,
}: CadastrosEstruturaViewProps) {
  const { showToast } = useToast();
  const [activeSection, setActiveSection] = useState<SectionKey>('sectors');

  // Setores state
  const [sectorName, setSectorName] = useState('');
  const [editingSectorId, setEditingSectorId] = useState<string | null>(null);
  const [savingSector, setSavingSector] = useState(false);

  // Categorias state
  const [categoryName, setCategoryName] = useState('');
  const [categorySectorId, setCategorySectorId] = useState<string>(sectors[0]?.id || '');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);

  // Laboratórios state
  const [labName, setLabName] = useState('');
  const [labAndar, setLabAndar] = useState('');
  const [labCapacidade, setLabCapacidade] = useState<number>(30);
  const [labCategoryId, setLabCategoryId] = useState<string>(categories[0]?.id || '');
  const [labCor, setLabCor] = useState<string>('slate');
  const [editingLabId, setEditingLabId] = useState<string | null>(null);
  const [savingLab, setSavingLab] = useState(false);

  // Professores state
  const [profName, setProfName] = useState('');
  const [profSectorIds, setProfSectorIds] = useState<string[]>([]);
  const [editingProfId, setEditingProfId] = useState<string | null>(null);
  const [savingProf, setSavingProf] = useState(false);

  // Disciplinas state
  const [discName, setDiscName] = useState('');
  const [discSectorIds, setDiscSectorIds] = useState<string[]>([]);
  const [editingDiscId, setEditingDiscId] = useState<string | null>(null);
  const [savingDisc, setSavingDisc] = useState(false);

  // Turmas state
  const [turmaName, setTurmaName] = useState('');
  const [turmaSectorIds, setTurmaSectorIds] = useState<string[]>([]);
  const [editingTurmaId, setEditingTurmaId] = useState<string | null>(null);
  const [savingTurma, setSavingTurma] = useState(false);
  const [turmasSqlModalOpen, setTurmasSqlModalOpen] = useState(false);

  // Time Slots state
  const [slotShift, setSlotShift] = useState<ShiftId>('manha');
  const [slotRotulo, setSlotRotulo] = useState('');
  const [slotHorario, setSlotHorario] = useState('');
  const [slotExtra, setSlotExtra] = useState(false);
  const [slotTipo, setSlotTipo] = useState('aula');
  const [slotCurso, setSlotCurso] = useState('Todos');
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [savingSlot, setSavingSlot] = useState(false);

  const toggleProfSector = (secId: string) => {
    setProfSectorIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const toggleDiscSector = (secId: string) => {
    setDiscSectorIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const toggleTurmaSector = (secId: string) => {
    setTurmaSectorIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  // Deletion confirm state
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'sector' | 'category' | 'lab' | 'professor' | 'discipline' | 'turma' | 'timeSlot';
    id: string;
    name: string;
  } | null>(null);

  const sectorMap = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // --- SETORES ---
  const handleSaveSector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !sectorName.trim()) return;
    setSavingSector(true);
    try {
      const trimName = sectorName.trim();
      if (editingSectorId) {
        const { error } = await supabase
          .from('sectors')
          .update({ nome: trimName, updated_by: actorName })
          .eq('id', editingSectorId);
        if (error) throw new Error(error.message);
        showToast('success', 'Setor atualizado com sucesso');
      } else {
        const slug = trimName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString(36);
        const { error } = await supabase.from('sectors').insert({
          id: slug,
          nome: trimName,
          subtitulo: '',
          cor: 'slate',
          ordem: sectors.length + 1,
          updated_by: actorName,
        });
        if (error) throw new Error(error.message);
        showToast('success', 'Setor cadastrado com sucesso');
      }
      setSectorName('');
      setEditingSectorId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar setor', err instanceof Error ? err.message : '');
    } finally {
      setSavingSector(false);
    }
  };

  // --- CATEGORIAS ---
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !categoryName.trim() || !categorySectorId) return;
    setSavingCategory(true);
    try {
      const trimName = categoryName.trim();
      if (editingCategoryId) {
        const { error } = await supabase
          .from('lab_categories')
          .update({
            nome: trimName,
            sector_id: categorySectorId,
            updated_by: actorName,
          })
          .eq('id', editingCategoryId);
        if (error) throw new Error(error.message);
        showToast('success', 'Categoria atualizada com sucesso');
      } else {
        const slug = `cat-${categorySectorId}-${Date.now().toString(36)}`;
        const { error } = await supabase.from('lab_categories').insert({
          id: slug,
          sector_id: categorySectorId,
          nome: trimName,
          cor: 'blue',
          ordem: categories.length + 1,
          updated_by: actorName,
        });
        if (error) throw new Error(error.message);
        showToast('success', 'Categoria cadastrada com sucesso');
      }
      setCategoryName('');
      setEditingCategoryId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar categoria', err instanceof Error ? err.message : '');
    } finally {
      setSavingCategory(false);
    }
  };

  // --- LABORATÓRIOS ---
  const handleSaveLabSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labName.trim() || !labCategoryId) return;
    setSavingLab(true);
    try {
      await onSaveLab(
        {
          nome: labName,
          andar: labAndar,
          capacidade: Number(labCapacidade) || 30,
          category_id: labCategoryId,
          cor: getLabFixedColor(
            sectorMap.get(categories.find((c) => c.id === labCategoryId)?.sector_id || '')?.id,
            labName,
            labCategoryId
          ).id,
          observacoes: '',
          ativo: true,
        },
        editingLabId || undefined
      );
      showToast('success', editingLabId ? 'Laboratório atualizado com sucesso' : 'Laboratório cadastrado com sucesso');
      setLabName('');
      setLabAndar('');
      setLabCapacidade(30);
      setLabCor('slate');
      setEditingLabId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar laboratório', err instanceof Error ? err.message : '');
    } finally {
      setSavingLab(false);
    }
  };

  const handleStartEditLab = (lab: Lab) => {
    setEditingLabId(lab.id);
    setLabName(lab.nome);
    setLabAndar(lab.andar || '');
    setLabCapacidade(lab.capacidade || 30);
    setLabCategoryId(lab.category_id);
    setLabCor(lab.cor || 'slate');
  };

  const handleCancelEditLab = () => {
    setEditingLabId(null);
    setLabName('');
    setLabAndar('');
    setLabCapacidade(30);
    setLabCor('slate');
  };

  // --- PROFESSORES ---
  const handleSaveProfessorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) return;
    setSavingProf(true);
    try {
      await onSaveProfessor(
        {
          name: profName,
          sector_ids: profSectorIds,
        },
        editingProfId || undefined
      );
      showToast('success', editingProfId ? 'Professor atualizado com sucesso' : 'Professor cadastrado com sucesso');
      setProfName('');
      setProfSectorIds([]);
      setEditingProfId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar professor', err instanceof Error ? err.message : '');
    } finally {
      setSavingProf(false);
    }
  };

  const handleStartEditProfessor = (prof: Professor) => {
    setEditingProfId(prof.id);
    setProfName(prof.name);
    setProfSectorIds(prof.sector_ids || []);
  };

  const handleCancelEditProfessor = () => {
    setEditingProfId(null);
    setProfName('');
    setProfSectorIds([]);
  };

  // --- DISCIPLINAS ---
  const handleSaveDisciplineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discName.trim()) return;
    setSavingDisc(true);
    try {
      await onSaveDiscipline(
        {
          name: discName,
          sector_ids: discSectorIds,
        },
        editingDiscId || undefined
      );
      showToast('success', editingDiscId ? 'Disciplina atualizada com sucesso' : 'Disciplina cadastrada com sucesso');
      setDiscName('');
      setDiscSectorIds([]);
      setEditingDiscId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar disciplina', err instanceof Error ? err.message : '');
    } finally {
      setSavingDisc(false);
    }
  };

  const handleStartEditDiscipline = (disc: Discipline) => {
    setEditingDiscId(disc.id);
    setDiscName(disc.name);
    setDiscSectorIds(disc.sector_ids || []);
  };

  const handleCancelEditDiscipline = () => {
    setEditingDiscId(null);
    setDiscName('');
    setDiscSectorIds([]);
  };

  // --- TURMAS ---
  const handleSaveTurmaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!turmaName.trim()) return;
    setSavingTurma(true);
    try {
      await onSaveTurma(
        {
          name: turmaName,
          sector_ids: turmaSectorIds,
        },
        editingTurmaId || undefined
      );
      showToast('success', editingTurmaId ? 'Turma atualizada com sucesso' : 'Turma cadastrada com sucesso');
      setTurmaName('');
      setTurmaSectorIds([]);
      setEditingTurmaId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar turma', err instanceof Error ? err.message : '');
    } finally {
      setSavingTurma(false);
    }
  };

  const handleStartEditTurma = (turma: Turma) => {
    setEditingTurmaId(turma.id);
    setTurmaName(turma.name);
    setTurmaSectorIds(turma.sector_ids || []);
  };

  const handleCancelEditTurma = () => {
    setEditingTurmaId(null);
    setTurmaName('');
    setTurmaSectorIds([]);
  };

  // --- TIME SLOTS ---
  const handleSaveTimeSlotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotRotulo.trim() || !slotHorario.trim()) return;
    setSavingSlot(true);
    try {
      await onSaveTimeSlot(
        {
          shift: slotShift,
          rotulo: slotRotulo.trim(),
          horario: slotHorario.trim(),
          extra: slotExtra,
          tipo: slotTipo,
          curso: slotCurso.trim(),
        },
        editingSlotId || undefined
      );
      showToast('success', editingSlotId ? 'Horário atualizado com sucesso' : 'Horário cadastrado com sucesso');
      setSlotRotulo('');
      setSlotHorario('');
      setSlotExtra(false);
      setSlotTipo('aula');
      setSlotCurso('Todos');
      setEditingSlotId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar horário', err instanceof Error ? err.message : '');
    } finally {
      setSavingSlot(false);
    }
  };

  const handleStartEditTimeSlot = (slot: TimeSlot) => {
    setEditingSlotId(slot.id);
    setSlotShift(slot.shift);
    setSlotRotulo(slot.rotulo);
    setSlotHorario(slot.horario);
    setSlotExtra(slot.extra);
    setSlotTipo(slot.tipo || 'aula');
    setSlotCurso(slot.curso || 'Todos');
  };

  const handleCancelEditTimeSlot = () => {
    setEditingSlotId(null);
    setSlotRotulo('');
    setSlotHorario('');
    setSlotExtra(false);
    setSlotTipo('aula');
    setSlotCurso('Todos');
  };

  // --- DELETE CONFIRMATION ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === 'sector') {
        const { error } = await supabase.from('sectors').delete().eq('id', deleteTarget.id);
        if (error) throw new Error(error.message);
        showToast('success', 'Setor excluído com sucesso');
      } else if (deleteTarget.type === 'category') {
        const { error } = await supabase.from('lab_categories').delete().eq('id', deleteTarget.id);
        if (error) throw new Error(error.message);
        showToast('success', 'Categoria excluída com sucesso');
      } else if (deleteTarget.type === 'lab') {
        await onDeleteLab(deleteTarget.id);
        showToast('success', 'Laboratório excluído com sucesso');
      } else if (deleteTarget.type === 'professor') {
        await onDeleteProfessor(deleteTarget.id);
        showToast('success', 'Professor excluído com sucesso');
      } else if (deleteTarget.type === 'discipline') {
        await onDeleteDiscipline(deleteTarget.id);
        showToast('success', 'Disciplina excluída com sucesso');
      } else if (deleteTarget.type === 'turma') {
        await onDeleteTurma(deleteTarget.id);
        showToast('success', 'Turma excluída com sucesso');
      } else if (deleteTarget.type === 'timeSlot') {
        await onDeleteTimeSlot(deleteTarget.id);
        showToast('success', 'Horário excluído com sucesso');
      }
      setDeleteTarget(null);
      await onRefreshAll();
    } catch (err) {
      showToast(
        'error',
        'Erro ao excluir registro',
        err instanceof Error ? err.message : 'Verifique se existem dependências vinculadas.'
      );
    }
  };

  return (
    <div className="flex flex-col max-w-6xl mx-auto rounded-2xl border border-slate-200 bg-slate-50/40 shadow-xs">
      {/* Cabeçalho normal da Seção (sem sticky/fixed) */}
      <div className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6 sm:py-5 shadow-xs">
        <div className="flex flex-col gap-3.5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Painel Administrativo</span>
            </div>
            <h2 className="mt-2 text-lg sm:text-xl font-bold text-slate-900">Cadastros e Estrutura</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Gestão centralizada de Setores, Categorias, Laboratórios, Professores e Disciplinas.
            </p>
          </div>

          {/* Abas internas */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl border border-slate-200 bg-slate-50 p-1.5 md:flex-wrap">
            <button
              type="button"
              onClick={() => setActiveSection('sectors')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'sectors'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-4 w-4" />
              <span>Setores ({sectors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('categories')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'categories'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>Categorias ({categories.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('labs')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'labs'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="h-4 w-4" />
              <span>Laboratórios ({labs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('professors')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'professors'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              <span>Professores ({professors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('disciplines')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'disciplines'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span>Disciplinas ({disciplines.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('turmas')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'turmas'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Turmas ({turmas.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('timeSlots')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                activeSection === 'timeSlots'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>Horários / Estudo Livre ({timeSlots.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Área de conteúdo com fluxo normal e espaçamento adequado (pt-6) */}
      <div className="px-4 pt-6 pb-10 sm:px-6 sm:pt-6 space-y-6">

      {/* SEÇÃO 1: SETORES */}
      {activeSection === 'sectors' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="h-5 w-5 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">
                {editingSectorId ? 'Editar Setor' : 'Novo Setor'}
              </h3>
            </div>

            <form onSubmit={handleSaveSector} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nome do Setor <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={sectorName}
                  onChange={(e) => setSectorName(e.target.value)}
                  placeholder="Ex.: Anatomia Humana"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingSector}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>{editingSectorId ? 'Salvar Alterações' : 'Cadastrar Setor'}</span>
                </button>
                {editingSectorId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSectorId(null);
                      setSectorName('');
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Setores Cadastrados</h3>
                <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">sectors</code> no Supabase</p>
              </div>
              <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                {sectors.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {sectors.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhum setor cadastrado.
                </div>
              ) : (
                sectors.map((sector) => {
                  const isEditing = editingSectorId === sector.id;
                  const sectorCategoriesCount = categories.filter((c) => c.sector_id === sector.id).length;
                  return (
                    <div
                      key={sector.id}
                      className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                        isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{sector.nome}</h4>
                        <p className="text-xs text-slate-500 mt-0.5">
                          ID: <code className="font-mono text-slate-600">{sector.id}</code> · {sectorCategoriesCount} categoria(s) vinculada(s)
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSectorId(sector.id);
                            setSectorName(sector.nome);
                          }}
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: 'sector', id: sector.id, name: sector.nome })
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 2: CATEGORIAS */}
      {activeSection === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Layers className="h-5 w-5 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">
                {editingCategoryId ? 'Editar Categoria' : 'Nova Categoria'}
              </h3>
            </div>

            <form onSubmit={handleSaveCategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nome da Categoria <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="Ex.: Morfologia e Anatomia"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Setor <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={categorySectorId}
                  onChange={(e) => setCategorySectorId(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="" disabled>
                    Selecione o setor...
                  </option>
                  {sectors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>{editingCategoryId ? 'Salvar Alterações' : 'Cadastrar Categoria'}</span>
                </button>
                {editingCategoryId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategoryId(null);
                      setCategoryName('');
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Categorias Cadastradas</h3>
                <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">lab_categories</code> no Supabase</p>
              </div>
              <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                {categories.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {categories.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhuma categoria cadastrada.
                </div>
              ) : (
                categories.map((cat) => {
                  const isEditing = editingCategoryId === cat.id;
                  const sector = sectorMap.get(cat.sector_id);
                  return (
                    <div
                      key={cat.id}
                      className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                        isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-slate-900 truncate">{cat.nome}</h4>
                          <span className="inline-flex h-6 px-2 items-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0">
                            {sector?.nome || cat.sector_id}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          ID: <code className="font-mono text-slate-600">{cat.id}</code>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCategoryId(cat.id);
                            setCategoryName(cat.nome);
                            setCategorySectorId(cat.sector_id);
                          }}
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: 'category', id: cat.id, name: cat.nome })
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 3: LABORATÓRIOS */}
      {activeSection === 'labs' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <FlaskConical className="h-5 w-5 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">
                {editingLabId ? 'Editar Laboratório' : 'Novo Laboratório'}
              </h3>
            </div>

            <form onSubmit={handleSaveLabSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nome do Laboratório <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  placeholder="Ex.: Laboratório de Anatomia 01"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Andar / Localização
                </label>
                <input
                  type="text"
                  value={labAndar}
                  onChange={(e) => setLabAndar(e.target.value)}
                  placeholder="Ex.: 3º Andar - Bloco A"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Capacidade (nº de alunos) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={labCapacidade}
                  onChange={(e) => setLabCapacidade(Number(e.target.value))}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Categoria (Setor) <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={labCategoryId}
                  onChange={(e) => setLabCategoryId(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="" disabled>
                    Selecione a categoria...
                  </option>
                  {categories.map((c) => {
                    const sec = sectorMap.get(c.sector_id);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({sec?.nome || c.sector_id})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Cor do Laboratório (fixada pelo sistema)
                </label>
                {(() => {
                  const currentCat = categories.find((c) => c.id === labCategoryId);
                  const currentSec = currentCat ? sectorMap.get(currentCat.sector_id) : undefined;
                  const currentFixed = getLabFixedColor(currentSec?.id || currentCat?.sector_id, labName, labCategoryId);
                  return (
                    <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800">
                      <span className={`h-3 w-3 rounded-full ${currentFixed.dot} shrink-0 ring-1 ring-black/10`} />
                      <span>
                        {currentFixed.name} · Borda{' '}
                        {currentFixed.id === 'anatomia'
                          ? 'Laranja'
                          : currentFixed.id === 'biociencias'
                          ? 'Azul Petróleo'
                          : currentFixed.id === 'odonto'
                          ? 'Fúcsia'
                          : 'Verde Musgo'}
                      </span>
                    </div>
                  );
                })()}
                <p className="mt-1 text-[11px] text-slate-500">
                  Cores fixas definidas no código: Anatomia (Laranja), Biociências (Azul Petróleo), Odontologia (Fúcsia) e Ed. Física (Verde Musgo).
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingLab}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>{editingLabId ? 'Salvar Alterações' : 'Cadastrar Laboratório'}</span>
                </button>
                {editingLabId && (
                  <button
                    type="button"
                    onClick={handleCancelEditLab}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Laboratórios Cadastrados</h3>
                <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">labs</code> no Supabase (ID gerado automaticamente)</p>
              </div>
              <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                {labs.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {labs.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhum laboratório cadastrado.
                </div>
              ) : (
                labs.map((lab) => {
                  const isEditing = editingLabId === lab.id;
                  const cat = categoryMap.get(lab.category_id);
                  const sec = sectorMap.get(cat?.sector_id || '');
                  const theme = getColorTheme(lab.cor, lab.category_id, sec?.id);
                  return (
                    <div
                      key={lab.id}
                      className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                        isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`h-3 w-3 rounded-full shrink-0 ${theme.dot}`} />
                          <h4 className="text-sm font-bold text-slate-900 truncate">{lab.nome}</h4>
                          <span className="inline-flex h-6 px-2 items-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0">
                            Cap: {lab.capacidade} alunos
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {lab.andar ? `${lab.andar} · ` : ''}Categoria: {cat?.nome || lab.category_id} ({sec?.nome || 'Geral'}) · ID: <code className="font-mono text-slate-600">{lab.id}</code>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditLab(lab)}
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: 'lab', id: lab.id, name: lab.nome })
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 4: PROFESSORES */}
      {activeSection === 'professors' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <GraduationCap className="h-5 w-5 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">
                {editingProfId ? 'Editar Professor' : 'Novo Professor'}
              </h3>
            </div>

            <form onSubmit={handleSaveProfessorSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nome do Professor <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  placeholder="Ex.: Prof. Dr. João Silva"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Setores de Atuação (Múltipla Seleção)
                </label>
                <div className="space-y-2 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {sectors.map((s) => {
                    const checked = profSectorIds.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProfSector(s.id)}
                          className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                        <span>{s.nome}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Se não selecionar nenhum, será considerado transversal.</p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingProf}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>{editingProfId ? 'Salvar Alterações' : 'Cadastrar Professor'}</span>
                </button>
                {editingProfId && (
                  <button
                    type="button"
                    onClick={handleCancelEditProfessor}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Professores Cadastrados</h3>
                <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">professors</code> e <code className="text-slate-700 font-mono">professor_sectors</code> no Supabase</p>
              </div>
              <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                {professors.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {professors.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhum professor cadastrado.
                </div>
              ) : (
                professors.map((prof) => {
                  const isEditing = editingProfId === prof.id;
                  return (
                    <div
                      key={prof.id}
                      className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                        isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{prof.name}</h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {prof.sector_ids && prof.sector_ids.length > 0 ? (
                            prof.sector_ids.map((secId) => {
                              const sec = sectorMap.get(secId);
                              return (
                                <span key={secId} className="inline-flex h-6 px-2 items-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0">
                                  {sec?.nome || secId}
                                </span>
                              );
                            })
                          ) : (
                            <span className="inline-flex h-6 px-2 items-center rounded-md bg-amber-50 text-[11px] font-semibold text-amber-800 shrink-0">
                              Transversal (Todos os Setores)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          ID: <code className="font-mono text-slate-600">{prof.id}</code>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditProfessor(prof)}
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: 'professor', id: prof.id, name: prof.name })
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 5: DISCIPLINAS */}
      {activeSection === 'disciplines' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <BookOpen className="h-5 w-5 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">
                {editingDiscId ? 'Editar Disciplina' : 'Nova Disciplina'}
              </h3>
            </div>

            <form onSubmit={handleSaveDisciplineSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nome da Disciplina <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={discName}
                  onChange={(e) => setDiscName(e.target.value)}
                  placeholder="Ex.: Anatomia Humana I"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Setores de Atuação (Múltipla Seleção)
                </label>
                <div className="space-y-2 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {sectors.map((s) => {
                    const checked = discSectorIds.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDiscSector(s.id)}
                          className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                        <span>{s.nome}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Se não selecionar nenhum, será considerado transversal.</p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingDisc}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>{editingDiscId ? 'Salvar Alterações' : 'Cadastrar Disciplina'}</span>
                </button>
                {editingDiscId && (
                  <button
                    type="button"
                    onClick={handleCancelEditDiscipline}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Disciplinas Cadastradas</h3>
                <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">disciplines</code> e <code className="text-slate-700 font-mono">discipline_sectors</code> no Supabase</p>
              </div>
              <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                {disciplines.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {disciplines.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhuma disciplina cadastrada.
                </div>
              ) : (
                disciplines.map((disc) => {
                  const isEditing = editingDiscId === disc.id;
                  return (
                    <div
                      key={disc.id}
                      className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                        isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{disc.name}</h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {disc.sector_ids && disc.sector_ids.length > 0 ? (
                            disc.sector_ids.map((secId) => {
                              const sec = sectorMap.get(secId);
                              return (
                                <span key={secId} className="inline-flex h-6 px-2 items-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0">
                                  {sec?.nome || secId}
                                </span>
                              );
                            })
                          ) : (
                            <span className="inline-flex h-6 px-2 items-center rounded-md bg-amber-50 text-[11px] font-semibold text-amber-800 shrink-0">
                              Transversal (Todos os Setores)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          ID: <code className="font-mono text-slate-600">{disc.id}</code>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditDiscipline(disc)}
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: 'discipline', id: disc.id, name: disc.name })
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 6: TURMAS */}
      {activeSection === 'turmas' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Users className="h-5 w-5 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">
                {editingTurmaId ? 'Editar Turma' : 'Nova Turma'}
              </h3>
            </div>

            <form onSubmit={handleSaveTurmaSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nome da Turma <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={turmaName}
                  onChange={(e) => setTurmaName(e.target.value)}
                  placeholder="Ex.: MED-2026-1A"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Setores de Atuação (Múltipla Seleção)
                </label>
                <div className="space-y-2 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {sectors.map((s) => {
                    const checked = turmaSectorIds.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTurmaSector(s.id)}
                          className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                        <span>{s.nome}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Se não selecionar nenhum, será considerado transversal.</p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingTurma}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>{editingTurmaId ? 'Salvar Alterações' : 'Cadastrar Turma'}</span>
                </button>
                {editingTurmaId && (
                  <button
                    type="button"
                    onClick={handleCancelEditTurma}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Turmas Cadastradas</h3>
                <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">turmas</code> e <code className="text-slate-700 font-mono">turma_sectors</code> no Supabase</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTurmasSqlModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Terminal className="h-3.5 w-3.5 text-slate-500" />
                  SQL do Supabase
                </button>
                <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                  {turmas.length}
                </span>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {turmas.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhuma turma cadastrada.
                </div>
              ) : (
                turmas.map((turma) => {
                  const isEditing = editingTurmaId === turma.id;
                  return (
                    <div
                      key={turma.id}
                      className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                        isEditing ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{turma.name}</h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {turma.sector_ids && turma.sector_ids.length > 0 ? (
                            turma.sector_ids.map((secId) => {
                              const sec = sectorMap.get(secId);
                              return (
                                <span key={secId} className="inline-flex h-6 px-2 items-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0">
                                  {sec?.nome || secId}
                                </span>
                              );
                            })
                          ) : (
                            <span className="inline-flex h-6 px-2 items-center rounded-md bg-amber-50 text-[11px] font-semibold text-amber-800 shrink-0">
                              Transversal (Todos os Setores)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          ID: <code className="font-mono text-slate-600">{turma.id}</code>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditTurma(turma)}
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: 'turma', id: turma.id, name: turma.name })
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 7: HORÁRIOS & ESTUDO LIVRE */}
      {activeSection === 'timeSlots' && (
        <div className="space-y-6">
          {/* Card com o Script SQL para o Supabase */}
          <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#003B6D] text-white">
                  <Terminal className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Script SQL para o Supabase (Estudo Livre & Monitoria)</h3>
                  <p className="text-xs text-slate-600">Execute este script no Editor SQL do Supabase para atualizar a tabela <code className="font-mono text-slate-800">time_slots</code> e inserir os blocos de Estudo Livre.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`-- 1. Adicionar colunas 'tipo' e 'curso' na tabela time_slots
ALTER TABLE public.time_slots 
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'aula',
  ADD COLUMN IF NOT EXISTS curso text;

-- 2. Inserir blocos de Estudo Livre / Monitoria
INSERT INTO public.time_slots (id, shift, rotulo, horario, extra, ordem, tipo, curso, updated_by)
VALUES
  ('slot-estudo-medicina-1', 'manha', '11:30 às 13:30', '11:30 - 13:30', true, 10, 'monitoria', 'Medicina', 'sistema'),
  ('slot-estudo-odonto-1', 'tarde', '13:00 às 17:00', '13:00 - 17:00', true, 11, 'monitoria', 'Odontologia', 'sistema'),
  ('slot-estudo-medicina-2', 'tarde', '17:00 às 18:30', '17:00 - 18:30', true, 12, 'monitoria', 'Medicina', 'sistema')
ON CONFLICT (id) DO UPDATE 
SET tipo = EXCLUDED.tipo, curso = EXCLUDED.curso, rotulo = EXCLUDED.rotulo, horario = EXCLUDED.horario;`);
                  showToast('success', 'Script SQL copiado para a área de transferência!');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#003B6D] text-xs font-bold text-white hover:bg-[#002e54] shadow-xs transition-colors"
              >
                Copiar Script SQL
              </button>
            </div>
            <textarea
              readOnly
              rows={11}
              value={`-- 1. Adicionar colunas 'tipo' e 'curso' na tabela time_slots
ALTER TABLE public.time_slots 
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'aula',
  ADD COLUMN IF NOT EXISTS curso text;

-- 2. Inserir blocos de Estudo Livre / Monitoria
INSERT INTO public.time_slots (id, shift, rotulo, horario, extra, ordem, tipo, curso, updated_by)
VALUES
  ('slot-estudo-medicina-1', 'manha', '11:30 às 13:30', '11:30 - 13:30', true, 10, 'monitoria', 'Medicina', 'sistema'),
  ('slot-estudo-odonto-1', 'tarde', '13:00 às 17:00', '13:00 - 17:00', true, 11, 'monitoria', 'Odontologia', 'sistema'),
  ('slot-estudo-medicina-2', 'tarde', '17:00 às 18:30', '17:00 - 18:30', true, 12, 'monitoria', 'Medicina', 'sistema')
ON CONFLICT (id) DO UPDATE 
SET tipo = EXCLUDED.tipo, curso = EXCLUDED.curso, rotulo = EXCLUDED.rotulo, horario = EXCLUDED.horario;`}
              className="w-full font-mono text-xs rounded-xl border border-blue-200 bg-white p-3 text-slate-800 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Clock className="h-5 w-5 text-slate-800" />
                <h3 className="text-base font-bold text-slate-900">
                  {editingSlotId ? 'Editar Horário' : 'Novo Horário / Bloco'}
                </h3>
              </div>

              <form onSubmit={handleSaveTimeSlotSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Turno <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={slotShift}
                    onChange={(e) => setSlotShift(e.target.value as ShiftId)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="manha">Manhã</option>
                    <option value="tarde">Tarde</option>
                    <option value="noite">Noite</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Rótulo na Grade <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={slotRotulo}
                    onChange={(e) => setSlotRotulo(e.target.value)}
                    placeholder="Ex.: 11:30 às 13:30 ou 8:00"
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Horário (para ordenação/comparação) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={slotHorario}
                    onChange={(e) => setSlotHorario(e.target.value)}
                    placeholder="Ex.: 11:30 ou 08:00"
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Tipo do Bloco <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={slotTipo}
                    onChange={(e) => setSlotTipo(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="aula">Aula Normal</option>
                    <option value="monitoria">Estudo Livre / Monitoria</option>
                    <option value="manutencao">Manutenção</option>
                  </select>
                </div>

                {slotTipo === 'monitoria' && (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Curso (Ex.: Medicina, Odontologia, Todos)
                    </label>
                    <input
                      type="text"
                      value={slotCurso}
                      onChange={(e) => setSlotCurso(e.target.value)}
                      placeholder="Ex.: Medicina"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={savingSlot}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{editingSlotId ? 'Salvar Alterações' : 'Cadastrar Horário'}</span>
                  </button>
                  {editingSlotId && (
                    <button
                      type="button"
                      onClick={handleCancelEditTimeSlot}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Horários Cadastrados</h3>
                  <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">time_slots</code> no Supabase</p>
                </div>
                <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                  {timeSlots.length}
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {timeSlots.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Nenhum horário cadastrado.
                  </div>
                ) : (
                  timeSlots.map((slot) => {
                    const isEditing = editingSlotId === slot.id;
                    const isMonitoria = slot.tipo === 'monitoria';
                    return (
                      <div
                        key={slot.id}
                        className={`flex items-center justify-between gap-4 px-6 py-4 transition-colors ${
                          isEditing ? 'bg-amber-50/60' : isMonitoria ? 'bg-slate-50' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-6 px-2 items-center rounded-md bg-slate-900 text-white text-[11px] font-bold uppercase tracking-wider shrink-0">
                              {slot.shift}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900 truncate">{slot.rotulo}</h4>
                            {isMonitoria && (
                              <span className="inline-flex h-6 px-2 items-center rounded-md bg-amber-100 text-amber-900 text-[11px] font-bold shrink-0">
                                Monitoria — {slot.curso || 'Geral'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Horário: <code className="font-mono text-slate-700">{slot.horario}</code> · Tipo: <span className="font-semibold text-slate-700">{slot.tipo || 'aula'}</span> · ID: <code className="font-mono text-slate-600">{slot.id}</code>
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditTimeSlot(slot)}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: 'timeSlot', id: slot.id, name: slot.rotulo })
                            }
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Modal de Confirmação de Exclusão */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Confirmar Exclusão</h3>
            <p className="mt-2 text-sm text-slate-600">
              Tem certeza de que deseja excluir <strong className="text-slate-900">"{deleteTarget.name}"</strong>? Esta ação removerá o registro permanentemente do Supabase.
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-rose-600 text-xs font-semibold text-white hover:bg-rose-700 transition-colors shadow-xs"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Sim, Excluir</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal SQL para Turmas */}
      {turmasSqlModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Terminal className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">SQL para Criar Tabelas de Turmas</h3>
                  <p className="text-xs text-slate-500">Execute este script no Editor SQL do seu projeto Supabase</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTurmasSqlModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4">
              <textarea
                readOnly
                rows={12}
                value={`CREATE TABLE IF NOT EXISTS public.turmas (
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

ALTER TABLE public.turmas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turma_sectors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir leitura de turmas" ON public.turmas FOR SELECT USING (true);
CREATE POLICY "Permitir modificacao de turmas" ON public.turmas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Permitir leitura de turma_sectors" ON public.turma_sectors FOR SELECT USING (true);
CREATE POLICY "Permitir modificacao de turma_sectors" ON public.turma_sectors FOR ALL USING (true) WITH CHECK (true);`}
                className="w-full font-mono text-xs rounded-xl border border-slate-300 bg-slate-50 p-3 text-slate-800 focus:outline-none"
              />
            </div>
            <div className="mt-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`CREATE TABLE IF NOT EXISTS public.turmas (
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

ALTER TABLE public.turmas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turma_sectors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir leitura de turmas" ON public.turmas FOR SELECT USING (true);
CREATE POLICY "Permitir modificacao de turmas" ON public.turmas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Permitir leitura de turma_sectors" ON public.turma_sectors FOR SELECT USING (true);
CREATE POLICY "Permitir modificacao de turma_sectors" ON public.turma_sectors FOR ALL USING (true) WITH CHECK (true);`);
                  showToast('success', 'SQL copiado para a área de transferência!');
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Copiar SQL
              </button>
              <button
                type="button"
                onClick={() => setTurmasSqlModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
