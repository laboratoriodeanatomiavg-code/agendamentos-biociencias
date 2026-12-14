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
  FileText,
  Calendar,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { LabCategory, Sector, Lab, Professor, Discipline, Turma, Course, PeriodItem, CatalogItem, CatalogItemType } from '../types';
import { useToast } from './ToastProvider';
import { getColorTheme, getLabFixedColor } from '../utils/colorPalette';
import { UserManagementPanel } from './UserManagementPanel';

interface CadastrosEstruturaViewProps {
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  professors: Professor[];
  disciplines: Discipline[];
  turmas: Turma[];
  courses: Course[];
  periods: PeriodItem[];
  catalogItems: CatalogItem[];
  actorName: string;
  isAdmin: boolean;
  onRefreshAll: () => Promise<void>;
  onSaveLab: (input: { nome: string; andar: string; capacidade: number; category_id: string; cor?: string; observacoes?: string; ativo?: boolean }, existingId?: string) => Promise<Lab>;
  onDeleteLab: (id: string) => Promise<void>;
  onSaveProfessor: (input: { name: string; sector_ids?: string[] }, existingId?: string) => Promise<Professor>;
  onDeleteProfessor: (id: string) => Promise<void>;
  onSaveDiscipline: (input: { name: string; sector_ids?: string[] }, existingId?: string) => Promise<Discipline>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onSaveTurma: (input: { name: string; sector_ids?: string[] }, existingId?: string) => Promise<Turma>;
  onDeleteTurma: (id: string) => Promise<void>;
  onSaveCourse: (input: { name: string }, existingId?: string) => Promise<Course>;
  onDeleteCourse: (id: string) => Promise<void>;
  onSavePeriod: (input: { name: string }, existingId?: string) => Promise<PeriodItem>;
  onDeletePeriod: (id: string) => Promise<void>;
  onAddCatalogItem: (tipo: CatalogItemType, sectorId: string | null, valor: string) => Promise<CatalogItem>;
  onDeleteCatalogItem: (id: string) => Promise<void>;
}

export type SectionKey = 'sectors' | 'categories' | 'labs' | 'professors' | 'disciplines' | 'turmas' | 'temas' | 'cursos' | 'periods' | 'users';

export function CadastrosEstruturaView({
  sectors,
  categories,
  labs,
  professors,
  disciplines,
  turmas,
  courses,
  periods,
  catalogItems,
  actorName,
  isAdmin,
  onRefreshAll,
  onSaveLab,
  onDeleteLab,
  onSaveProfessor,
  onDeleteProfessor,
  onSaveDiscipline,
  onDeleteDiscipline,
  onSaveTurma,
  onDeleteTurma,
  onSaveCourse,
  onDeleteCourse,
  onSavePeriod,
  onDeletePeriod,
  onAddCatalogItem,
  onDeleteCatalogItem,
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
  const [categoryColor, setCategoryColor] = useState('blue');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);

  // Laboratórios state
  const [labName, setLabName] = useState('');
  const [labAndar, setLabAndar] = useState('');
  const [labCapacidade, setLabCapacidade] = useState<number>(30);
  const [labCategoryId, setLabCategoryId] = useState<string>(categories[0]?.id || '');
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

  // Cursos state
  const [courseName, setCourseName] = useState('');
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [savingCourse, setSavingCourse] = useState(false);

  // Períodos state
  const [periodName, setPeriodName] = useState('');
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [savingPeriod, setSavingPeriod] = useState(false);

  // Temas / Conteúdo da Aula state
  const [themeName, setThemeName] = useState('');
  const [themeSectorId, setThemeSectorId] = useState<string>('');
  const [savingTheme, setSavingTheme] = useState(false);

  // Deletion confirm state
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'sector' | 'category' | 'lab' | 'professor' | 'discipline' | 'turma' | 'course' | 'period' | 'catalog';
    id: string;
    name: string;
  } | null>(null);

  const sectorMap = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // --- SETORES ---
  const handleSaveSectorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectorName.trim()) return;
    setSavingSector(true);
    try {
      const payload = { nome: sectorName.trim(), updated_by: actorName };
      if (editingSectorId) {
        const { error } = await supabase.from('sectors').update(payload).eq('id', editingSectorId);
        if (error) throw new Error(error.message);
        showToast('success', 'Setor atualizado');
      } else {
        const slug = sectorName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const { error } = await supabase.from('sectors').insert({ id: slug, ...payload });
        if (error) throw new Error(error.message);
        showToast('success', 'Setor cadastrado');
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
  const handleSaveCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim() || !categorySectorId) return;
    setSavingCategory(true);
    try {
      const payload = { nome: categoryName.trim().toUpperCase(), sector_id: categorySectorId, cor: categoryColor, updated_by: actorName };
      if (editingCategoryId) {
        const { error } = await supabase.from('lab_categories').update(payload).eq('id', editingCategoryId);
        if (error) throw new Error(error.message);
        showToast('success', 'Categoria atualizada');
      } else {
        const slug = `cat-${categorySectorId}-${Date.now().toString(36)}`;
        const { error } = await supabase.from('lab_categories').insert({ id: slug, ...payload, ordem: categories.length + 1 });
        if (error) throw new Error(error.message);
        showToast('success', 'Categoria cadastrada');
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
      await onSaveLab({
        nome: labName.trim(),
        andar: labAndar.trim(),
        capacidade: Number(labCapacidade) || 30,
        category_id: labCategoryId,
      }, editingLabId || undefined);
      showToast('success', editingLabId ? 'Laboratório atualizado' : 'Laboratório cadastrado');
      setLabName('');
      setLabAndar('');
      setLabCapacidade(30);
      setEditingLabId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar laboratório', err instanceof Error ? err.message : '');
    } finally {
      setSavingLab(false);
    }
  };

  // --- PROFESSORES ---
  const handleSaveProfessorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) return;
    setSavingProf(true);
    try {
      await onSaveProfessor({ name: profName.trim(), sector_ids: profSectorIds }, editingProfId || undefined);
      showToast('success', editingProfId ? 'Professor atualizado' : 'Professor cadastrado');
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

  // --- DISCIPLINAS ---
  const handleSaveDisciplineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discName.trim()) return;
    setSavingDisc(true);
    try {
      await onSaveDiscipline({ name: discName.trim(), sector_ids: discSectorIds }, editingDiscId || undefined);
      showToast('success', editingDiscId ? 'Disciplina atualizada' : 'Disciplina cadastrada');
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

  // --- TURMAS ---
  const handleSaveTurmaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!turmaName.trim()) return;
    setSavingTurma(true);
    try {
      await onSaveTurma({ name: turmaName.trim(), sector_ids: turmaSectorIds }, editingTurmaId || undefined);
      showToast('success', editingTurmaId ? 'Turma atualizada' : 'Turma cadastrada');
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

  // --- CURSOS ---
  const handleSaveCourseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseName.trim()) return;
    setSavingCourse(true);
    try {
      await onSaveCourse({ name: courseName.trim() }, editingCourseId || undefined);
      showToast('success', editingCourseId ? 'Curso atualizado' : 'Curso cadastrado');
      setCourseName('');
      setEditingCourseId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar curso', err instanceof Error ? err.message : '');
    } finally {
      setSavingCourse(false);
    }
  };

  // --- PERÍODOS ---
  const handleSavePeriodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodName.trim()) return;
    setSavingPeriod(true);
    try {
      await onSavePeriod({ name: periodName.trim() }, editingPeriodId || undefined);
      showToast('success', editingPeriodId ? 'Período atualizado' : 'Período cadastrado');
      setPeriodName('');
      setEditingPeriodId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar período', err instanceof Error ? err.message : '');
    } finally {
      setSavingPeriod(false);
    }
  };

  // --- TEMAS (Conteúdo da Aula) ---
  const handleSaveThemeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!themeName.trim()) return;
    setSavingTheme(true);
    try {
      await onAddCatalogItem('tema', themeSectorId || null, themeName.trim());
      showToast('success', 'Conteúdo da aula cadastrado');
      setThemeName('');
      setThemeSectorId('');
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar conteúdo', err instanceof Error ? err.message : '');
    } finally {
      setSavingTheme(false);
    }
  };

  // --- DELETE CONFIRMATION ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === 'sector') {
        const { error } = await supabase.from('sectors').delete().eq('id', deleteTarget.id);
        if (error) throw new Error(error.message);
        showToast('success', 'Setor excluído');
      } else if (deleteTarget.type === 'category') {
        const { error } = await supabase.from('lab_categories').delete().eq('id', deleteTarget.id);
        if (error) throw new Error(error.message);
        showToast('success', 'Categoria excluída');
      } else if (deleteTarget.type === 'lab') {
        await onDeleteLab(deleteTarget.id);
        showToast('success', 'Laboratório excluído');
      } else if (deleteTarget.type === 'professor') {
        await onDeleteProfessor(deleteTarget.id);
        showToast('success', 'Professor excluído');
      } else if (deleteTarget.type === 'discipline') {
        await onDeleteDiscipline(deleteTarget.id);
        showToast('success', 'Disciplina excluída');
      } else if (deleteTarget.type === 'turma') {
        await onDeleteTurma(deleteTarget.id);
        showToast('success', 'Turma excluída');
      } else if (deleteTarget.type === 'course') {
        await onDeleteCourse(deleteTarget.id);
        showToast('success', 'Curso excluído');
      } else if (deleteTarget.type === 'period') {
        await onDeletePeriod(deleteTarget.id);
        showToast('success', 'Período excluído');
      } else if (deleteTarget.type === 'catalog') {
        await onDeleteCatalogItem(deleteTarget.id);
        showToast('success', 'Item excluído');
      }
      setDeleteTarget(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao excluir registro', err instanceof Error ? err.message : '');
    }
  };

  const themesList = useMemo(() => {
    return catalogItems.filter((i) => i.tipo === 'tema' || i.tipo === 'conteudo');
  }, [catalogItems]);

  return (
    <div className="flex flex-col max-w-6xl mx-auto rounded-2xl border border-slate-200 bg-slate-50/40 shadow-xs">
      {/* Cabeçalho */}
      <div className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6 sm:py-5 shadow-xs">
        <div className="flex flex-col gap-3.5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Painel Administrativo</span>
            </div>
            <h2 className="mt-2 text-lg sm:text-xl font-bold text-slate-900">Cadastros e Estrutura</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Gestão centralizada de Setores, Cursos, Períodos, Conteúdos da Aula, Laboratórios e Usuários.
            </p>
          </div>

          {/* Abas internas com hover */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl border border-slate-200 bg-slate-50 p-1.5 md:flex-wrap">
            <button
              type="button"
              onClick={() => setActiveSection('sectors')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'sectors'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-4 w-4" />
              <span>Setores ({sectors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('categories')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'categories'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>Categorias ({categories.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('labs')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'labs'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="h-4 w-4" />
              <span>Laboratórios ({labs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('professors')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'professors'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              <span>Professores ({professors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('disciplines')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'disciplines'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span>Disciplinas ({disciplines.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('turmas')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'turmas'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Turmas ({turmas.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('temas')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'temas'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-4 w-4" />
              <span>Conteúdo da Aula ({themesList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('cursos')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'cursos'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              <span>Cursos ({courses.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('periods')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                activeSection === 'periods'
                  ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="h-4 w-4" />
              <span>Períodos ({periods.length})</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveSection('users')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                  activeSection === 'users'
                    ? 'bg-slate-900 text-white shadow-2xs hover:bg-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="h-4 w-4" />
                <span>Usuários</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="px-4 pt-6 pb-10 sm:px-6 sm:pt-6 space-y-6">
        {/* SEÇÃO: SETORES */}
        {activeSection === 'sectors' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Building2 className="h-5 w-5 text-slate-800" />
                  <h3 className="text-base font-bold text-slate-900">
                    {editingSectorId ? 'Editar Setor' : 'Novo Setor'}
                  </h3>
                </div>
                <form onSubmit={handleSaveSectorSubmit} className="mt-4 space-y-4">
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
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingSector}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingSectorId ? 'Salvar' : 'Cadastrar Setor'}</span>
                    </button>
                    {editingSectorId && (
                      <button
                        type="button"
                        onClick={() => { setEditingSectorId(null); setSectorName(''); }}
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
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum setor cadastrado.</div>
                  ) : (
                    sectors.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{s.nome}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{s.id}</code></p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => { setEditingSectorId(s.id); setSectorName(s.nome); }}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'sector', id: s.id, name: s.nome })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: CATEGORIAS */}
        {activeSection === 'categories' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Layers className="h-5 w-5 text-slate-800" />
                  <h3 className="text-base font-bold text-slate-900">
                    {editingCategoryId ? 'Editar Categoria' : 'Nova Categoria'}
                  </h3>
                </div>
                <form onSubmit={handleSaveCategorySubmit} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Nome da Categoria <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={categoryName}
                      onChange={(e) => setCategoryName(e.target.value)}
                      placeholder="Ex.: Laboratório Prático"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Setor Vinculado <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={categorySectorId}
                      onChange={(e) => setCategorySectorId(e.target.value)}
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    >
                      {sectors.map((s) => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Cor do Tema
                    </label>
                    <select
                      value={categoryColor}
                      onChange={(e) => setCategoryColor(e.target.value)}
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    >
                      <option value="blue">Azul (Blue)</option>
                      <option value="amber">Âmbar (Amber)</option>
                      <option value="emerald">Esmeralda (Emerald)</option>
                      <option value="violet">Violeta (Violet)</option>
                      <option value="rose">Rosa (Rose)</option>
                      <option value="cyan">Ciano (Cyan)</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingCategory}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingCategoryId ? 'Salvar' : 'Cadastrar Categoria'}</span>
                    </button>
                    {editingCategoryId && (
                      <button
                        type="button"
                        onClick={() => { setEditingCategoryId(null); setCategoryName(''); }}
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
                    <div className="p-8 text-center text-sm text-slate-500">Nenhuma categoria cadastrada.</div>
                  ) : (
                    categories.map((c) => {
                      const sec = sectorMap.get(c.sector_id);
                      return (
                        <div key={c.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">{c.nome}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {sec ? `Setor: ${sec.nome}` : ''} · Cor: {c.cor || 'default'} · ID: <code className="font-mono text-slate-600">{c.id}</code>
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCategoryId(c.id);
                                setCategoryName(c.nome);
                                setCategorySectorId(c.sector_id);
                                setCategoryColor(c.cor || 'blue');
                              }}
                              className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'category', id: c.id, name: c.nome })}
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

        {/* SEÇÃO: LABORATÓRIOS */}
        {activeSection === 'labs' && (
          <div className="space-y-6">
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
                      placeholder="Ex.: Lab Anatomia 1"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Categoria <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={labCategoryId}
                      onChange={(e) => setLabCategoryId(e.target.value)}
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.nome}</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                        Andar
                      </label>
                      <input
                        type="text"
                        value={labAndar}
                        onChange={(e) => setLabAndar(e.target.value)}
                        placeholder="Ex.: 2º Andar"
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                        Capacidade
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={labCapacidade}
                        onChange={(e) => setLabCapacidade(Number(e.target.value))}
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingLab}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingLabId ? 'Salvar' : 'Cadastrar Laboratório'}</span>
                    </button>
                    {editingLabId && (
                      <button
                        type="button"
                        onClick={() => { setEditingLabId(null); setLabName(''); setLabAndar(''); }}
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
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">labs</code> no Supabase</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {labs.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {labs.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum laboratório cadastrado.</div>
                  ) : (
                    labs.map((l) => {
                      const cat = categoryMap.get(l.category_id);
                      return (
                        <div key={l.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">{l.nome}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {cat ? `Categoria: ${cat.nome}` : ''} {l.andar ? `· ${l.andar}` : ''} · {l.capacidade} vagas
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLabId(l.id);
                                setLabName(l.nome);
                                setLabAndar(l.andar || '');
                                setLabCapacidade(l.capacidade || 30);
                                setLabCategoryId(l.category_id);
                              }}
                              className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'lab', id: l.id, name: l.nome })}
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

        {/* SEÇÃO: PROFESSORES */}
        {activeSection === 'professors' && (
          <div className="space-y-6">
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
                      placeholder="Ex.: Prof. Dr. Silva"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Setores Vinculados
                    </label>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2.5">
                      {sectors.map((s) => {
                        const checked = profSectorIds.includes(s.id);
                        return (
                          <label key={s.id} className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setProfSectorIds([...profSectorIds, s.id]);
                                } else {
                                  setProfSectorIds(profSectorIds.filter((id) => id !== s.id));
                                }
                              }}
                              className="rounded text-slate-900 focus:ring-slate-900"
                            />
                            <span>{s.nome}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingProf}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingProfId ? 'Salvar' : 'Cadastrar Professor'}</span>
                    </button>
                    {editingProfId && (
                      <button
                        type="button"
                        onClick={() => { setEditingProfId(null); setProfName(''); setProfSectorIds([]); }}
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
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">professors</code> no Supabase</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {professors.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {professors.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum professor cadastrado.</div>
                  ) : (
                    professors.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{p.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {p.sector_ids && p.sector_ids.length > 0
                              ? `Setores: ${p.sector_ids.map((id) => sectorMap.get(id)?.nome).filter(Boolean).join(', ')}`
                              : 'Sem setor restrito'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProfId(p.id);
                              setProfName(p.name);
                              setProfSectorIds(p.sector_ids || []);
                            }}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'professor', id: p.id, name: p.name })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: DISCIPLINAS */}
        {activeSection === 'disciplines' && (
          <div className="space-y-6">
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
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Setores Vinculados
                    </label>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2.5">
                      {sectors.map((s) => {
                        const checked = discSectorIds.includes(s.id);
                        return (
                          <label key={s.id} className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setDiscSectorIds([...discSectorIds, s.id]);
                                } else {
                                  setDiscSectorIds(discSectorIds.filter((id) => id !== s.id));
                                }
                              }}
                              className="rounded text-slate-900 focus:ring-slate-900"
                            />
                            <span>{s.nome}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingDisc}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingDiscId ? 'Salvar' : 'Cadastrar Disciplina'}</span>
                    </button>
                    {editingDiscId && (
                      <button
                        type="button"
                        onClick={() => { setEditingDiscId(null); setDiscName(''); setDiscSectorIds([]); }}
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
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">disciplines</code> no Supabase</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {disciplines.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {disciplines.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhuma disciplina cadastrada.</div>
                  ) : (
                    disciplines.map((d) => (
                      <div key={d.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{d.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {d.sector_ids && d.sector_ids.length > 0
                              ? `Setores: ${d.sector_ids.map((id) => sectorMap.get(id)?.nome).filter(Boolean).join(', ')}`
                              : 'Transversal'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDiscId(d.id);
                              setDiscName(d.name);
                              setDiscSectorIds(d.sector_ids || []);
                            }}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'discipline', id: d.id, name: d.name })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: TURMAS */}
        {activeSection === 'turmas' && (
          <div className="space-y-6">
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
                      placeholder="Ex.: MED-1A"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Setores Vinculados
                    </label>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2.5">
                      {sectors.map((s) => {
                        const checked = turmaSectorIds.includes(s.id);
                        return (
                          <label key={s.id} className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setTurmaSectorIds([...turmaSectorIds, s.id]);
                                } else {
                                  setTurmaSectorIds(turmaSectorIds.filter((id) => id !== s.id));
                                }
                              }}
                              className="rounded text-slate-900 focus:ring-slate-900"
                            />
                            <span>{s.nome}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingTurma}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingTurmaId ? 'Salvar' : 'Cadastrar Turma'}</span>
                    </button>
                    {editingTurmaId && (
                      <button
                        type="button"
                        onClick={() => { setEditingTurmaId(null); setTurmaName(''); setTurmaSectorIds([]); }}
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
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">turmas</code> no Supabase</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {turmas.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {turmas.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhuma turma cadastrada.</div>
                  ) : (
                    turmas.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{t.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {t.sector_ids && t.sector_ids.length > 0
                              ? `Setores: ${t.sector_ids.map((id) => sectorMap.get(id)?.nome).filter(Boolean).join(', ')}`
                              : 'Transversal'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTurmaId(t.id);
                              setTurmaName(t.name);
                              setTurmaSectorIds(t.sector_ids || []);
                            }}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'turma', id: t.id, name: t.name })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: CONTEÚDO DA AULA (TEMAS) */}
        {activeSection === 'temas' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <FileText className="h-5 w-5 text-slate-800" />
                  <h3 className="text-base font-bold text-slate-900">Novo Conteúdo da Aula</h3>
                </div>
                <form onSubmit={handleSaveThemeSubmit} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Tema / Conteúdo <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={themeName}
                      onChange={(e) => setThemeName(e.target.value)}
                      placeholder="Ex.: Osteologia do Crânio"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Setor Vinculado (Opcional)
                    </label>
                    <select
                      value={themeSectorId}
                      onChange={(e) => setThemeSectorId(e.target.value)}
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    >
                      <option value="">Transversal (Todos os Setores)</option>
                      {sectors.map((s) => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={savingTheme}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Cadastrar Conteúdo</span>
                  </button>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Conteúdos Cadastrados</h3>
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">catalog_items</code> (tipo 'tema')</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {themesList.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {themesList.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum conteúdo cadastrado.</div>
                  ) : (
                    themesList.map((item) => {
                      const sec = item.sector_id ? sectorMap.get(item.sector_id) : null;
                      return (
                        <div key={item.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">{item.valor}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {sec ? `Setor: ${sec.nome}` : 'Transversal'} · ID: <code className="font-mono text-slate-600">{item.id}</code>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'catalog', id: item.id, name: item.valor })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: CURSOS */}
        {activeSection === 'cursos' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <GraduationCap className="h-5 w-5 text-slate-800" />
                  <h3 className="text-base font-bold text-slate-900">
                    {editingCourseId ? 'Editar Curso' : 'Novo Curso'}
                  </h3>
                </div>
                <form onSubmit={handleSaveCourseSubmit} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Nome do Curso <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      placeholder="Ex.: Medicina"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingCourse}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingCourseId ? 'Salvar' : 'Cadastrar Curso'}</span>
                    </button>
                    {editingCourseId && (
                      <button
                        type="button"
                        onClick={() => { setEditingCourseId(null); setCourseName(''); }}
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
                    <h3 className="text-base font-bold text-slate-900">Cursos Cadastrados</h3>
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">courses</code> no Supabase</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {courses.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {courses.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum curso cadastrado.</div>
                  ) : (
                    courses.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{c.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{c.id}</code></p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => { setEditingCourseId(c.id); setCourseName(c.name); }}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'course', id: c.id, name: c.name })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: PERÍODOS */}
        {activeSection === 'periods' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs h-fit">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Calendar className="h-5 w-5 text-slate-800" />
                  <h3 className="text-base font-bold text-slate-900">
                    {editingPeriodId ? 'Editar Período' : 'Novo Período'}
                  </h3>
                </div>
                <form onSubmit={handleSavePeriodSubmit} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Nome do Período <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={periodName}
                      onChange={(e) => setPeriodName(e.target.value)}
                      placeholder="Ex.: 2º Período"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingPeriod}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{editingPeriodId ? 'Salvar' : 'Cadastrar Período'}</span>
                    </button>
                    {editingPeriodId && (
                      <button
                        type="button"
                        onClick={() => { setEditingPeriodId(null); setPeriodName(''); }}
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
                    <h3 className="text-base font-bold text-slate-900">Períodos Cadastrados</h3>
                    <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">periods</code> no Supabase</p>
                  </div>
                  <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                    {periods.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {periods.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum período cadastrado.</div>
                  ) : (
                    periods.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{p.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{p.id}</code></p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => { setEditingPeriodId(p.id); setPeriodName(p.name); }}
                            className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'period', id: p.id, name: p.name })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEÇÃO: USUÁRIOS */}
        {activeSection === 'users' && isAdmin && (
          <UserManagementPanel />
        )}



      </div>

      {/* Confirmação de exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Excluir "{deleteTarget.name}"?</h3>
            <p className="text-xs text-slate-600">Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita.</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 text-xs font-semibold text-white hover:bg-rose-700 shadow-xs"
              >
                Excluir definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
