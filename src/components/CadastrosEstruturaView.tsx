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
  Loader2,
  Search,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { LabCategory, Sector, Lab, Professor, Discipline, Turma, Course, CatalogItem, CatalogItemType } from '../types';
import { useToast } from './ToastProvider';
import { getColorTheme, getLabFixedColor } from '../utils/colorPalette';
import { UserManagementPanel } from './UserManagementPanel';
import { SearchableSelect } from './SearchableSelect';
import { ListSearchBar } from './ListSearchBar';
import { toUppercaseTitle, toTitleCase, normalizeSearchText } from '../utils/textUtils';

interface CadastrosEstruturaViewProps {
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  professors: Professor[];
  disciplines: Discipline[];
  turmas: Turma[];
  courses: Course[];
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
  onAddCatalogItem: (tipo: CatalogItemType, sectorId: string | null, valor: string) => Promise<CatalogItem>;
  onDeleteCatalogItem: (id: string) => Promise<void>;
}

export type SectionKey = 'sectors' | 'categories' | 'labs' | 'professors' | 'disciplines' | 'turmas' | 'temas' | 'cursos' | 'users';

export function CadastrosEstruturaView({
  sectors,
  categories,
  labs,
  professors,
  disciplines,
  turmas,
  courses,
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

  // Temas / Conteúdo da Aula state
  const [themeName, setThemeName] = useState('');
  const [themeSectorId, setThemeSectorId] = useState<string>('');
  const [savingTheme, setSavingTheme] = useState(false);

  // Deletion confirm state
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'sector' | 'category' | 'lab' | 'professor' | 'discipline' | 'turma' | 'course' | 'catalog';
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Pesquisa global e por seção
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchBySection, setSearchBySection] = useState<Partial<Record<SectionKey, string>>>({});
  const getSectionSearch = (key: SectionKey) => searchBySection[key] || '';
  const setSectionSearch = (key: SectionKey, value: string) => {
    setSearchBySection((prev) => ({ ...prev, [key]: value }));
  };

  const sectorMap = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // --- SETORES ---
  const handleSaveSectorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectorName.trim()) return;
    setSavingSector(true);
    try {
      const normalizedName = sectorName.trim().toLocaleUpperCase('pt-BR');
      const payload = { nome: normalizedName, updated_by: actorName };
      if (editingSectorId) {
        const { error } = await supabase.from('sectors').update(payload).eq('id', editingSectorId);
        if (error) throw new Error(error.message);
        showToast('success', 'Setor atualizado');
      } else {
        const slug =
          normalizedName
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || `setor-${Date.now().toString(36)}`;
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

  // --- TEMAS (Conteúdo da Aula) ---
  const handleSaveThemeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!themeName.trim()) return;
    setSavingTheme(true);
    try {
      await onAddCatalogItem('conteudo', themeSectorId || null, themeName.trim());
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
    if (!deleteTarget || deleting) return;
    setDeleting(true);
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
      } else if (deleteTarget.type === 'catalog') {
        await onDeleteCatalogItem(deleteTarget.id);
        showToast('success', 'Item excluído');
      }
      setDeleteTarget(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao excluir registro', err instanceof Error ? err.message : '');
    } finally {
      setDeleting(false);
    }
  };

  const themesList = useMemo(() => {
    return catalogItems.filter((i) => i.tipo === 'conteudo' || (i.tipo as string) === 'tema');
  }, [catalogItems]);

  const matchesSearch = (query: string, ...fields: Array<string | null | undefined>) => {
    const normalizedQuery = normalizeSearchText(query);
    if (!normalizedQuery) return true;
    return fields.some((field) => normalizeSearchText(field).includes(normalizedQuery));
  };

  const filteredSectors = useMemo(() => {
    const q = searchBySection.sectors || '';
    if (!q.trim()) return sectors;
    return sectors.filter((s) => matchesSearch(q, s.nome, s.id));
  }, [sectors, searchBySection.sectors]);

  const filteredCategories = useMemo(() => {
    const q = searchBySection.categories || '';
    if (!q.trim()) return categories;
    return categories.filter((c) => {
      const sec = sectorMap.get(c.sector_id);
      return matchesSearch(q, c.nome, c.id, c.cor, sec?.nome);
    });
  }, [categories, searchBySection.categories, sectorMap]);

  const filteredLabs = useMemo(() => {
    const q = searchBySection.labs || '';
    if (!q.trim()) return labs;
    return labs.filter((l) => {
      const cat = categoryMap.get(l.category_id);
      return matchesSearch(q, l.nome, l.id, l.andar, cat?.nome);
    });
  }, [labs, searchBySection.labs, categoryMap]);

  const filteredProfessors = useMemo(() => {
    const q = searchBySection.professors || '';
    if (!q.trim()) return professors;
    return professors.filter((p) => {
      const sectorNames = (p.sector_ids || []).map((id) => sectorMap.get(id)?.nome);
      return matchesSearch(q, p.name, p.id, ...sectorNames);
    });
  }, [professors, searchBySection.professors, sectorMap]);

  const filteredDisciplines = useMemo(() => {
    const q = searchBySection.disciplines || '';
    if (!q.trim()) return disciplines;
    return disciplines.filter((d) => {
      const sectorNames = (d.sector_ids || []).map((id) => sectorMap.get(id)?.nome);
      return matchesSearch(q, d.name, d.id, ...sectorNames);
    });
  }, [disciplines, searchBySection.disciplines, sectorMap]);

  const filteredTurmas = useMemo(() => {
    const q = searchBySection.turmas || '';
    if (!q.trim()) return turmas;
    return turmas.filter((t) => {
      const sectorNames = (t.sector_ids || []).map((id) => sectorMap.get(id)?.nome);
      return matchesSearch(q, t.name, t.id, ...sectorNames);
    });
  }, [turmas, searchBySection.turmas, sectorMap]);

  const filteredThemes = useMemo(() => {
    const q = searchBySection.temas || '';
    if (!q.trim()) return themesList;
    return themesList.filter((item) => {
      const sec = item.sector_id ? sectorMap.get(item.sector_id) : null;
      return matchesSearch(q, item.valor, item.id, sec?.nome || 'Transversal');
    });
  }, [themesList, searchBySection.temas, sectorMap]);

  const filteredCourses = useMemo(() => {
    const q = searchBySection.cursos || '';
    if (!q.trim()) return courses;
    return courses.filter((c) => matchesSearch(q, c.name, c.id));
  }, [courses, searchBySection.cursos]);

  const trimmedGlobalSearch = globalSearch.trim();
  const isGlobalSearching = trimmedGlobalSearch.length > 0;

  const globalResults = useMemo(() => {
    const q = globalSearch.trim();
    if (!q) {
      return {
        sectors: [] as Sector[],
        categories: [] as LabCategory[],
        labs: [] as Lab[],
        professors: [] as Professor[],
        disciplines: [] as Discipline[],
        turmas: [] as Turma[],
        courses: [] as Course[],
        themes: [] as CatalogItem[],
        total: 0,
      };
    }

    const matchedSectors = sectors.filter((s) => matchesSearch(q, s.nome, s.id));
    const matchedCategories = categories.filter((c) => {
      const sec = sectorMap.get(c.sector_id);
      return matchesSearch(q, c.nome, c.id, c.cor, sec?.nome);
    });
    const matchedLabs = labs.filter((l) => {
      const cat = categoryMap.get(l.category_id);
      const sec = cat ? sectorMap.get(cat.sector_id) : undefined;
      return matchesSearch(q, l.nome, l.id, l.andar, cat?.nome, sec?.nome);
    });
    const matchedProfessors = professors.filter((p) => {
      const sectorNames = (p.sector_ids || []).map((id) => sectorMap.get(id)?.nome);
      return matchesSearch(q, p.name, p.id, ...sectorNames);
    });
    const matchedDisciplines = disciplines.filter((d) => {
      const sectorNames = (d.sector_ids || []).map((id) => sectorMap.get(id)?.nome);
      return matchesSearch(q, d.name, d.id, ...sectorNames);
    });
    const matchedTurmas = turmas.filter((t) => {
      const sectorNames = (t.sector_ids || []).map((id) => sectorMap.get(id)?.nome);
      return matchesSearch(q, t.name, t.id, ...sectorNames);
    });
    const matchedCourses = courses.filter((c) => matchesSearch(q, c.name, c.id));
    const matchedThemes = themesList.filter((item) => {
      const sec = item.sector_id ? sectorMap.get(item.sector_id) : null;
      return matchesSearch(q, item.valor, item.id, sec?.nome || 'Transversal');
    });

    const total =
      matchedSectors.length +
      matchedCategories.length +
      matchedLabs.length +
      matchedProfessors.length +
      matchedDisciplines.length +
      matchedTurmas.length +
      matchedCourses.length +
      matchedThemes.length;

    return {
      sectors: matchedSectors,
      categories: matchedCategories,
      labs: matchedLabs,
      professors: matchedProfessors,
      disciplines: matchedDisciplines,
      turmas: matchedTurmas,
      courses: matchedCourses,
      themes: matchedThemes,
      total,
    };
  }, [globalSearch, sectors, categories, labs, professors, disciplines, turmas, courses, themesList, sectorMap, categoryMap]);

  const handleOpenSectionFromGlobal = (section: SectionKey, prefillSearch = true) => {
    const q = globalSearch.trim();
    if (prefillSearch && q && section !== 'users') {
      setSectionSearch(section, q);
    }
    setGlobalSearch('');
    setActiveSection(section);
  };

  const handleTabClick = (section: SectionKey) => {
    if (isGlobalSearching) {
      setGlobalSearch('');
    }
    setActiveSection(section);
  };

  return (
    <div className="flex flex-col max-w-6xl mx-auto rounded-lg border border-slate-200/80 bg-slate-50/40 shadow-none">
      {/* Cabeçalho */}
      <div className="border-b border-slate-200/80 bg-white px-3 py-2.5 sm:px-4 sm:py-3 shadow-none rounded-t-lg">
        <div className="flex flex-col gap-2">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-2.5">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-md bg-[#003B6D]/90 px-2 py-0.5 text-[11px] font-semibold text-white">
                <FolderKanban className="h-3 w-3" />
                <span>Painel Administrativo</span>
              </div>
              <h2 className="mt-1 text-sm sm:text-base font-semibold text-slate-900">Cadastros e Estrutura</h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                Gestão centralizada de Setores, Cursos, Conteúdos da Aula, Laboratórios e Usuários.
              </p>
            </div>
            <div className="w-full md:w-80 lg:w-96 shrink-0">
              <ListSearchBar
                value={globalSearch}
                onChange={setGlobalSearch}
                placeholder="Buscar em todas as seções (ex.: Anatomia)..."
                ariaLabel="Pesquisa global em todos os cadastros"
              />
            </div>
          </div>

          {/* Abas internas com hover */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-slate-200/80 bg-slate-50 p-1 md:flex-wrap">
            <button
              type="button"
              onClick={() => handleTabClick('sectors')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'sectors'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Setores ({sectors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('categories')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'categories'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Categorias ({categories.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('labs')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'labs'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Laboratórios ({labs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('professors')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'professors'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Professores ({professors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('disciplines')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'disciplines'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Disciplinas ({disciplines.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('turmas')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'turmas'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Turmas ({turmas.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('temas')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'temas'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Conteúdo da Aula ({themesList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabClick('cursos')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                !isGlobalSearching && activeSection === 'cursos'
                  ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Cursos ({courses.length})</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleTabClick('users')}
                className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-md px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all hover:bg-slate-100 ${
                  !isGlobalSearching && activeSection === 'users'
                    ? 'bg-[#003B6D]/90 text-white shadow-2xs hover:bg-[#003B6D]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Usuários</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="px-2.5 pt-2.5 pb-4 sm:px-3 sm:pt-3 space-y-2">
        {/* RESULTADOS DA BUSCA GLOBAL */}
        {isGlobalSearching && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 shadow-2xs">
              <div className="flex items-center gap-2.5 text-sm text-slate-700">
                <Search className="h-4 w-4 text-slate-500 shrink-0" />
                <span>
                  <strong className="text-slate-900 tabular-nums">{globalResults.total}</strong>{' '}
                  {globalResults.total === 1 ? 'resultado encontrado' : 'resultados encontrados'} para{' '}
                  <strong className="text-slate-900">&ldquo;{trimmedGlobalSearch}&rdquo;</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGlobalSearch('')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                <span>Limpar busca global</span>
              </button>
            </div>

            {globalResults.total === 0 ? (
              <div className="rounded-lg border border-slate-200/80 bg-white p-6 text-center shadow-2xs">
                <Search className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-slate-900">Nenhum registro encontrado</h3>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  Não encontramos itens em nenhuma seção contendo &ldquo;{trimmedGlobalSearch}&rdquo;.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                {globalResults.sectors.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Building2 className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Setores')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.sectors.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('sectors')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.sectors.map((s) => {
                        const displayNome = (s.nome || '').toLocaleUpperCase('pt-BR');
                        return (
                          <div key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                            <div>
                              <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(s.nome)}</h4>
                              <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{(s.id || '').toLowerCase()}</code></p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSectorId(s.id);
                                  setSectorName(displayNome);
                                  handleOpenSectionFromGlobal('sectors');
                                }}
                                className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'sector', id: s.id, name: displayNome })}
                                className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {globalResults.categories.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Layers className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Categorias')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.categories.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('categories')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.categories.map((c) => {
                        const sec = sectorMap.get(c.sector_id);
                        return (
                          <div key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                            <div>
                              <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(c.nome)}</h4>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {sec ? `Setor: ${toTitleCase(sec.nome)}` : ''} · Cor: {c.cor || 'default'} · ID: <code className="font-mono text-slate-600">{c.id}</code>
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
                                  handleOpenSectionFromGlobal('categories');
                                }}
                                className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'category', id: c.id, name: c.nome })}
                                className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {globalResults.labs.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <FlaskConical className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Laboratórios')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.labs.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('labs')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.labs.map((l) => {
                        const cat = categoryMap.get(l.category_id);
                        return (
                          <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                            <div>
                              <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(l.nome)}</h4>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {cat ? `Categoria: ${toTitleCase(cat.nome)}` : ''} {l.andar ? `· ${toTitleCase(l.andar)}` : ''} · {l.capacidade} vagas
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
                                  handleOpenSectionFromGlobal('labs');
                                }}
                                className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'lab', id: l.id, name: l.nome })}
                                className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {globalResults.professors.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <GraduationCap className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Professores')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.professors.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('professors')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.professors.map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(p.name)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {p.sector_ids && p.sector_ids.length > 0
                                ? `Setores: ${p.sector_ids.map((id) => toTitleCase(sectorMap.get(id)?.nome)).filter(Boolean).join(', ')}`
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
                                handleOpenSectionFromGlobal('professors');
                              }}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'professor', id: p.id, name: p.name })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {globalResults.disciplines.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <BookOpen className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Disciplinas')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.disciplines.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('disciplines')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.disciplines.map((d) => (
                        <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(d.name)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {d.sector_ids && d.sector_ids.length > 0
                                ? `Setores: ${d.sector_ids.map((id) => toTitleCase(sectorMap.get(id)?.nome)).filter(Boolean).join(', ')}`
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
                                handleOpenSectionFromGlobal('disciplines');
                              }}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'discipline', id: d.id, name: d.name })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {globalResults.turmas.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Users className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Turmas')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.turmas.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('turmas')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.turmas.map((t) => (
                        <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(t.name)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {t.sector_ids && t.sector_ids.length > 0
                                ? `Setores: ${t.sector_ids.map((id) => toTitleCase(sectorMap.get(id)?.nome)).filter(Boolean).join(', ')}`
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
                                handleOpenSectionFromGlobal('turmas');
                              }}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'turma', id: t.id, name: t.name })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {globalResults.courses.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <GraduationCap className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Cursos')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.courses.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('cursos')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.courses.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(c.name)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{c.id}</code></p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCourseId(c.id);
                                setCourseName(c.name);
                                handleOpenSectionFromGlobal('cursos');
                              }}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'course', id: c.id, name: c.name })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {globalResults.themes.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                    <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <FileText className="h-4 w-4 text-slate-800" />
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-900">{toUppercaseTitle('Conteúdos da Aula')}</h3>
                        <span className="inline-flex h-5 px-1.5 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums">
                          {globalResults.themes.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSectionFromGlobal('temas')}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir seção
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                      {globalResults.themes.map((item) => {
                        const sec = item.sector_id ? sectorMap.get(item.sector_id) : null;
                        return (
                          <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                            <div>
                              <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(item.valor)}</h4>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {sec ? `Setor: ${toTitleCase(sec.nome)}` : 'Transversal'} · ID: <code className="font-mono text-slate-600">{item.id}</code>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'catalog', id: item.id, name: item.valor })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SEÇÃO: SETORES */}
        {!isGlobalSearching && activeSection === 'sectors' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Building2 className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingSectorId ? 'Editar Setor' : 'Novo Setor'}
                  </h3>
                </div>
                <form onSubmit={handleSaveSectorSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome do Setor <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={sectorName}
                      onChange={(e) => setSectorName(e.target.value)}
                      placeholder="Ex.: ANATOMIA HUMANA"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs uppercase text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingSector}
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingSector ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingSectorId ? 'Salvar' : 'Cadastrar Setor'}</span>
                        </>
                      )}
                    </button>
                    {editingSectorId && (
                      <button
                        type="button"
                        onClick={() => { setEditingSectorId(null); setSectorName(''); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Setores Cadastrados')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">sectors</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('sectors').trim()
                        ? `${filteredSectors.length} / ${sectors.length}`
                        : sectors.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('sectors')}
                    onChange={(val) => setSectionSearch('sectors', val)}
                    placeholder="Pesquisar setor por nome ou ID..."
                    ariaLabel="Pesquisar setores cadastrados"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {sectors.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum setor cadastrado.</div>
                  ) : filteredSectors.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('sectors').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredSectors.map((s) => {
                      const displayNome = (s.nome || '').toLocaleUpperCase('pt-BR');
                      const displayId = s.id || '';
                      return (
                        <div key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(s.nome)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{displayId.toLowerCase()}</code></p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => { setEditingSectorId(s.id); setSectorName(displayNome); }}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'sector', id: s.id, name: displayNome })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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

        {/* SEÇÃO: CATEGORIAS */}
        {!isGlobalSearching && activeSection === 'categories' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Layers className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingCategoryId ? 'Editar Categoria' : 'Nova Categoria'}
                  </h3>
                </div>
                <form onSubmit={handleSaveCategorySubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome da Categoria <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={categoryName}
                      onChange={(e) => setCategoryName(e.target.value)}
                      placeholder="Ex.: Laboratório Prático"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Setor Vinculado <span className="text-rose-500">*</span>
                    </label>
                    <div className="mt-1.5">
                      <SearchableSelect
                        size="sm"
                        ariaLabel="Setor Vinculado"
                        value={categorySectorId}
                        onChange={setCategorySectorId}
                        options={sectors.map((s) => ({ value: s.id, label: s.nome }))}
                        placeholder="Selecione o setor..."
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Cor do Tema
                    </label>
                    <div className="mt-1.5">
                      <SearchableSelect
                        size="sm"
                        ariaLabel="Cor do Tema"
                        value={categoryColor}
                        onChange={setCategoryColor}
                        options={[
                          { value: 'blue', label: 'Azul (Blue)' },
                          { value: 'amber', label: 'Âmbar (Amber)' },
                          { value: 'emerald', label: 'Esmeralda (Emerald)' },
                          { value: 'violet', label: 'Violeta (Violet)' },
                          { value: 'rose', label: 'Rosa (Rose)' },
                          { value: 'cyan', label: 'Ciano (Cyan)' },
                        ]}
                        placeholder="Selecione a cor..."
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingCategory}
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingCategory ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingCategoryId ? 'Salvar' : 'Cadastrar Categoria'}</span>
                        </>
                      )}
                    </button>
                    {editingCategoryId && (
                      <button
                        type="button"
                        onClick={() => { setEditingCategoryId(null); setCategoryName(''); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Categorias Cadastradas')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">lab_categories</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('categories').trim()
                        ? `${filteredCategories.length} / ${categories.length}`
                        : categories.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('categories')}
                    onChange={(val) => setSectionSearch('categories', val)}
                    placeholder="Pesquisar categoria por nome, setor, cor ou ID..."
                    ariaLabel="Pesquisar categorias cadastradas"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {categories.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhuma categoria cadastrada.</div>
                  ) : filteredCategories.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('categories').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredCategories.map((c) => {
                      const sec = sectorMap.get(c.sector_id);
                      return (
                        <div key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(c.nome)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {sec ? `Setor: ${toTitleCase(sec.nome)}` : ''} · Cor: {c.cor || 'default'} · ID: <code className="font-mono text-slate-600">{c.id}</code>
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
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'category', id: c.id, name: c.nome })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'labs' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <FlaskConical className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingLabId ? 'Editar Laboratório' : 'Novo Laboratório'}
                  </h3>
                </div>
                <form onSubmit={handleSaveLabSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome do Laboratório <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                      placeholder="Ex.: Lab Anatomia 1"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Categoria <span className="text-rose-500">*</span>
                    </label>
                    <div className="mt-1.5">
                      <SearchableSelect
                        size="sm"
                        ariaLabel="Categoria"
                        value={labCategoryId}
                        onChange={setLabCategoryId}
                        options={categories.map((c) => {
                          const sec = sectorMap.get(c.sector_id);
                          return { value: c.id, label: c.nome, sublabel: sec?.nome };
                        })}
                        placeholder="Selecione a categoria..."
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                        Andar
                      </label>
                      <input
                        type="text"
                        value={labAndar}
                        onChange={(e) => setLabAndar(e.target.value)}
                        placeholder="Ex.: 2º Andar"
                        className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                        Capacidade
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={labCapacidade}
                        onChange={(e) => setLabCapacidade(Number(e.target.value))}
                        className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingLab}
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingLab ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingLabId ? 'Salvar' : 'Cadastrar Laboratório'}</span>
                        </>
                      )}
                    </button>
                    {editingLabId && (
                      <button
                        type="button"
                        onClick={() => { setEditingLabId(null); setLabName(''); setLabAndar(''); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Laboratórios Cadastrados')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">labs</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('labs').trim()
                        ? `${filteredLabs.length} / ${labs.length}`
                        : labs.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('labs')}
                    onChange={(val) => setSectionSearch('labs', val)}
                    placeholder="Pesquisar laboratório por nome, categoria ou andar..."
                    ariaLabel="Pesquisar laboratórios cadastrados"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {labs.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum laboratório cadastrado.</div>
                  ) : filteredLabs.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('labs').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredLabs.map((l) => {
                      const cat = categoryMap.get(l.category_id);
                      return (
                        <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(l.nome)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {cat ? `Categoria: ${toTitleCase(cat.nome)}` : ''} {l.andar ? `· ${toTitleCase(l.andar)}` : ''} · {l.capacidade} vagas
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
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'lab', id: l.id, name: l.nome })}
                              className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'professors' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <GraduationCap className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingProfId ? 'Editar Professor' : 'Novo Professor'}
                  </h3>
                </div>
                <form onSubmit={handleSaveProfessorSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome do Professor <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={profName}
                      onChange={(e) => setProfName(e.target.value)}
                      placeholder="Ex.: Prof. Dr. Silva"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600 mb-1.5">
                      Setores Vinculados
                    </label>
                    <div className="space-y-1 max-h-40 overflow-y-auto border border-slate-200/80 rounded-lg p-2">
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
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingProf ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingProfId ? 'Salvar' : 'Cadastrar Professor'}</span>
                        </>
                      )}
                    </button>
                    {editingProfId && (
                      <button
                        type="button"
                        onClick={() => { setEditingProfId(null); setProfName(''); setProfSectorIds([]); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Professores Cadastrados')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">professors</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('professors').trim()
                        ? `${filteredProfessors.length} / ${professors.length}`
                        : professors.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('professors')}
                    onChange={(val) => setSectionSearch('professors', val)}
                    placeholder="Pesquisar professor por nome ou setor..."
                    ariaLabel="Pesquisar professores cadastrados"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {professors.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum professor cadastrado.</div>
                  ) : filteredProfessors.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('professors').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredProfessors.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(p.name)}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {p.sector_ids && p.sector_ids.length > 0
                              ? `Setores: ${p.sector_ids.map((id) => toTitleCase(sectorMap.get(id)?.nome)).filter(Boolean).join(', ')}`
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
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'professor', id: p.id, name: p.name })}
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'disciplines' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <BookOpen className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingDiscId ? 'Editar Disciplina' : 'Nova Disciplina'}
                  </h3>
                </div>
                <form onSubmit={handleSaveDisciplineSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome da Disciplina <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={discName}
                      onChange={(e) => setDiscName(e.target.value)}
                      placeholder="Ex.: Anatomia Humana I"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600 mb-1.5">
                      Setores Vinculados
                    </label>
                    <div className="space-y-1 max-h-40 overflow-y-auto border border-slate-200/80 rounded-lg p-2">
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
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingDisc ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingDiscId ? 'Salvar' : 'Cadastrar Disciplina'}</span>
                        </>
                      )}
                    </button>
                    {editingDiscId && (
                      <button
                        type="button"
                        onClick={() => { setEditingDiscId(null); setDiscName(''); setDiscSectorIds([]); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Disciplinas Cadastradas')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">disciplines</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('disciplines').trim()
                        ? `${filteredDisciplines.length} / ${disciplines.length}`
                        : disciplines.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('disciplines')}
                    onChange={(val) => setSectionSearch('disciplines', val)}
                    placeholder="Pesquisar disciplina por nome ou setor..."
                    ariaLabel="Pesquisar disciplinas cadastradas"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {disciplines.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhuma disciplina cadastrada.</div>
                  ) : filteredDisciplines.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('disciplines').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredDisciplines.map((d) => (
                      <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(d.name)}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {d.sector_ids && d.sector_ids.length > 0
                              ? `Setores: ${d.sector_ids.map((id) => toTitleCase(sectorMap.get(id)?.nome)).filter(Boolean).join(', ')}`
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
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'discipline', id: d.id, name: d.name })}
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'turmas' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Users className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingTurmaId ? 'Editar Turma' : 'Nova Turma'}
                  </h3>
                </div>
                <form onSubmit={handleSaveTurmaSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome da Turma <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={turmaName}
                      onChange={(e) => setTurmaName(e.target.value)}
                      placeholder="Ex.: MED-1A"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600 mb-1.5">
                      Setores Vinculados
                    </label>
                    <div className="space-y-1 max-h-40 overflow-y-auto border border-slate-200/80 rounded-lg p-2">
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
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingTurma ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingTurmaId ? 'Salvar' : 'Cadastrar Turma'}</span>
                        </>
                      )}
                    </button>
                    {editingTurmaId && (
                      <button
                        type="button"
                        onClick={() => { setEditingTurmaId(null); setTurmaName(''); setTurmaSectorIds([]); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Turmas Cadastradas')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">turmas</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('turmas').trim()
                        ? `${filteredTurmas.length} / ${turmas.length}`
                        : turmas.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('turmas')}
                    onChange={(val) => setSectionSearch('turmas', val)}
                    placeholder="Pesquisar turma por nome ou setor..."
                    ariaLabel="Pesquisar turmas cadastradas"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {turmas.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhuma turma cadastrada.</div>
                  ) : filteredTurmas.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('turmas').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredTurmas.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(t.name)}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {t.sector_ids && t.sector_ids.length > 0
                              ? `Setores: ${t.sector_ids.map((id) => toTitleCase(sectorMap.get(id)?.nome)).filter(Boolean).join(', ')}`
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
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'turma', id: t.id, name: t.name })}
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'temas' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <FileText className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">Novo Conteúdo da Aula</h3>
                </div>
                <form onSubmit={handleSaveThemeSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Tema / Conteúdo <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={themeName}
                      onChange={(e) => setThemeName(e.target.value)}
                      placeholder="Ex.: Osteologia do Crânio"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Setor Vinculado (Opcional)
                    </label>
                    <div className="mt-1.5">
                      <SearchableSelect
                        size="sm"
                        ariaLabel="Setor Vinculado"
                        value={themeSectorId}
                        onChange={setThemeSectorId}
                        options={[
                          { value: '', label: 'Transversal (Todos os Setores)' },
                          ...sectors.map((s) => ({ value: s.id, label: s.nome })),
                        ]}
                        placeholder="Transversal (Todos os Setores)"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingTheme}
                    className="w-full min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                  >
                    {savingTheme ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        <span>Cadastrar Conteúdo</span>
                      </>
                    )}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Conteúdos Cadastrados')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">catalog_items</code> (tipo 'conteudo')</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('temas').trim()
                        ? `${filteredThemes.length} / ${themesList.length}`
                        : themesList.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('temas')}
                    onChange={(val) => setSectionSearch('temas', val)}
                    placeholder="Pesquisar conteúdo por tema, setor ou ID..."
                    ariaLabel="Pesquisar conteúdos cadastrados"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {themesList.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum conteúdo cadastrado.</div>
                  ) : filteredThemes.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('temas').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredThemes.map((item) => {
                      const sec = item.sector_id ? sectorMap.get(item.sector_id) : null;
                      return (
                        <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(item.valor)}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {sec ? `Setor: ${toTitleCase(sec.nome)}` : 'Transversal'} · ID: <code className="font-mono text-slate-600">{item.id}</code>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'catalog', id: item.id, name: item.valor })}
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'cursos' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs h-fit">
                <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <GraduationCap className="h-5 w-5 text-slate-800" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {editingCourseId ? 'Editar Curso' : 'Novo Curso'}
                  </h3>
                </div>
                <form onSubmit={handleSaveCourseSubmit} className="mt-2.5 space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-normal text-slate-600">
                      Nome do Curso <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      placeholder="Ex.: Medicina"
                      className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingCourse}
                      className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 transition-colors shadow-2xs"
                    >
                      {savingCourse ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>{editingCourseId ? 'Salvar' : 'Cadastrar Curso'}</span>
                        </>
                      )}
                    </button>
                    {editingCourseId && (
                      <button
                        type="button"
                        onClick={() => { setEditingCourseId(null); setCourseName(''); }}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="lg:col-span-2 rounded-lg border border-slate-200/80 bg-white shadow-2xs overflow-hidden flex flex-col">
                <div className="shrink-0 border-b border-slate-200/80 bg-slate-50 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Cursos Cadastrados')}</h3>
                      <p className="text-xs text-slate-500">Tabela <code className="text-slate-700 font-mono">courses</code> no Supabase</p>
                    </div>
                    <span className="inline-flex h-5 px-2 items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                      {getSectionSearch('cursos').trim()
                        ? `${filteredCourses.length} / ${courses.length}`
                        : courses.length}
                    </span>
                  </div>
                  <ListSearchBar
                    value={getSectionSearch('cursos')}
                    onChange={(val) => setSectionSearch('cursos', val)}
                    placeholder="Pesquisar curso por nome ou ID..."
                    ariaLabel="Pesquisar cursos cadastrados"
                  />
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                  {courses.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">Nenhum curso cadastrado.</div>
                  ) : filteredCourses.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      Nenhum item encontrado para &ldquo;{getSectionSearch('cursos').trim()}&rdquo;.
                    </div>
                  ) : (
                    filteredCourses.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/80 transition-colors">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">{toTitleCase(c.name)}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">ID: <code className="font-mono text-slate-600">{c.id}</code></p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => { setEditingCourseId(c.id); setCourseName(c.name); }}
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 items-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'course', id: c.id, name: c.name })}
                            className="inline-flex min-h-[40px] sm:min-h-[32px] sm:h-8 w-10 sm:w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100 transition-colors"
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
        {!isGlobalSearching && activeSection === 'users' && isAdmin && (
          <UserManagementPanel />
        )}



      </div>

      {/* Confirmação de exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3">
          <div className="w-full max-w-md rounded-xl border border-slate-200/80 bg-white p-3 sm:p-4 shadow-2xs space-y-2.5">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900">Excluir "{deleteTarget.name}"?</h3>
            <p className="text-xs text-slate-600">Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita.</p>
            <div className="flex items-center justify-end gap-1.5 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-[#D9162A]/90 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#D9162A] disabled:opacity-60 shadow-2xs"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{deleting ? 'Excluindo...' : 'Excluir definitivamente'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
