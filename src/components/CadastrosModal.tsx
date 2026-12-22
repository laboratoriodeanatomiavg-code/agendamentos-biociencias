import React, { useMemo, useState } from 'react';
import {
  Building2,
  Clock,
  Layers,
  Loader2,
  Plus,
  Settings,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type {
  CatalogItem,
  CatalogItemType,
  Lab,
  LabCategory,
  Sector,
  ShiftId,
  TimeSlot,
} from '../types';
import { getLabFixedColor } from '../utils/colorPalette';
import { useToast } from './ToastProvider';
import { UserManagementPanel } from './UserManagementPanel';
import { SearchableSelect } from './SearchableSelect';
import { ConfirmDialog } from './ConfirmDialog';

interface CadastrosModalProps {
  open: boolean;
  isAdmin: boolean;
  actorName: string;
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  catalogItems: CatalogItem[];
  autoReallocate: boolean;
  onAddCatalogItem: (
    tipo: CatalogItemType,
    sectorId: string | null,
    valor: string
  ) => Promise<CatalogItem>;
  onDeleteCatalogItem: (itemId: string) => Promise<void>;
  onToggleAutoReallocate: (enabled: boolean) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onClose: () => void;
}

type TabKey = 'catalogo' | 'labs' | 'horarios' | 'usuarios' | 'config';

const CATALOG_TYPES: { id: CatalogItemType; label: string; placeholder: string }[] = [
  { id: 'professor', label: 'Professores', placeholder: 'Nome do(a) professor(a)' },
  { id: 'disciplina', label: 'Disciplinas', placeholder: 'Nome da disciplina' },
  { id: 'curso', label: 'Cursos', placeholder: 'Ex.: Medicina, Odontologia' },
  { id: 'turma', label: 'Turmas', placeholder: 'Ex.: MED-2A' },
  { id: 'conteudo', label: 'Conteúdos / Temas', placeholder: 'Ex.: Osteologia do Crânio' },
  { id: 'material', label: 'Materiais', placeholder: 'Ex.: Microscópios, EPI' },
];

export function CadastrosModal({
  open,
  isAdmin,
  actorName,
  sectors,
  categories,
  labs,
  timeSlots,
  catalogItems,
  autoReallocate,
  onAddCatalogItem,
  onDeleteCatalogItem,
  onToggleAutoReallocate,
  onRefreshAll,
  onClose,
}: CadastrosModalProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('catalogo');

  // Catálogo
  const [selectedSectorId, setSelectedSectorId] = useState<string>(sectors[0]?.id || 'anatomia');
  const [selectedCatalogType, setSelectedCatalogType] = useState<CatalogItemType>('professor');
  const [newCatalogValue, setNewCatalogValue] = useState('');
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Novo Laboratório
  const [labName, setLabName] = useState('');
  const [labCategoryId, setLabCategoryId] = useState(categories[0]?.id || '');
  const [labCapacity, setLabCapacity] = useState(30);
  const [labFloor, setLabFloor] = useState('');
  const [labColor, setLabColor] = useState('amber');
  const [savingLab, setSavingLab] = useState(false);

  // Nova Categoria
  const [catName, setCatName] = useState('');
  const [catSectorId, setCatSectorId] = useState(sectors[0]?.id || 'anatomia');
  const [catColor, setCatColor] = useState('blue');
  const [savingCategory, setSavingCategory] = useState(false);

  // Novo Horário
  const [slotShift, setSlotShift] = useState<ShiftId>('manha');
  const [slotLabel, setSlotLabel] = useState('');
  const [slotTime, setSlotTime] = useState('');
  const [slotExtra, setSlotExtra] = useState(false);
  const [savingSlot, setSavingSlot] = useState(false);
  const [deletingCatalogId, setDeletingCatalogId] = useState<string | null>(null);
  const [deletingSlotId, setDeletingSlotId] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<
    | { type: 'slot'; id: string; label?: string }
    | { type: 'catalog'; id: string; label?: string }
    | null
  >(null);

  const filteredCatalogItems = useMemo(() => {
    return catalogItems.filter(
      (i) =>
        i.tipo === selectedCatalogType &&
        (selectedSectorId === 'global' ? i.sector_id === null : i.sector_id === selectedSectorId)
    );
  }, [catalogItems, selectedCatalogType, selectedSectorId]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  if (!open) return null;

  const handleAddCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatalogValue.trim()) return;
    setSavingCatalog(true);
    try {
      await onAddCatalogItem(
        selectedCatalogType,
        selectedSectorId === 'global' ? null : selectedSectorId,
        newCatalogValue.trim()
      );
      setNewCatalogValue('');
      showToast('success', 'Item cadastrado no Supabase');
    } catch (err) {
      showToast('error', 'Erro ao cadastrar', err instanceof Error ? err.message : '');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleCreateLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !labName.trim() || !labCategoryId) return;
    setSavingLab(true);
    try {
      const slug = `${labCategoryId}-${labName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
      const cat = categories.find((c) => c.id === labCategoryId);
      const fixedColor = getLabFixedColor(cat?.sector_id, labName, labCategoryId);
      const { error } = await supabase.from('labs').insert({
        id: slug,
        category_id: labCategoryId,
        nome: labName.trim(),
        capacidade: Math.max(0, Number(labCapacity) || 0),
        andar: labFloor.trim(),
        cor: fixedColor.id,
        ativo: true,
        ordem: labs.length + 1,
        updated_by: actorName,
      });
      if (error) throw new Error(error.message);
      setLabName('');
      setLabFloor('');
      await onRefreshAll();
      showToast('success', 'Laboratório criado');
    } catch (err) {
      showToast('error', 'Erro ao criar laboratório', err instanceof Error ? err.message : '');
    } finally {
      setSavingLab(false);
    }
  };

  const handleToggleLabActive = async (lab: Lab) => {
    if (!supabase) return;
    try {
      const { error } = await supabase
        .from('labs')
        .update({ ativo: !lab.ativo, updated_by: actorName })
        .eq('id', lab.id);
      if (error) throw new Error(error.message);
      await onRefreshAll();
      showToast('success', lab.ativo ? 'Laboratório desativado' : 'Laboratório reativado');
    } catch (err) {
      showToast('error', 'Erro ao atualizar laboratório', err instanceof Error ? err.message : '');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !catName.trim()) return;
    setSavingCategory(true);
    try {
      const slug = `cat-${catSectorId}-${Date.now().toString(36)}`;
      const { error } = await supabase.from('lab_categories').insert({
        id: slug,
        sector_id: catSectorId,
        nome: catName.trim().toUpperCase(),
        cor: catColor,
        ordem: categories.length + 1,
        updated_by: actorName,
      });
      if (error) throw new Error(error.message);
      setCatName('');
      await onRefreshAll();
      showToast('success', 'Categoria cadastrada');
    } catch (err) {
      showToast('error', 'Erro ao criar categoria', err instanceof Error ? err.message : '');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleCreateTimeSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !slotLabel.trim() || !slotTime.trim()) return;
    setSavingSlot(true);
    try {
      const slug = `slot-${slotShift}-${Date.now().toString(36)}`;
      const { error } = await supabase.from('time_slots').insert({
        id: slug,
        shift: slotShift,
        rotulo: slotLabel.trim(),
        horario: slotTime.trim(),
        extra: slotExtra,
        ordem: timeSlots.length + 1,
        updated_by: actorName,
      });
      if (error) throw new Error(error.message);
      setSlotLabel('');
      setSlotTime('');
      setSlotExtra(false);
      await onRefreshAll();
      showToast('success', 'Horário adicionado');
    } catch (err) {
      showToast('error', 'Erro ao criar horário', err instanceof Error ? err.message : '');
    } finally {
      setSavingSlot(false);
    }
  };

  const executeDeleteTimeSlot = async (slotId: string) => {
    if (!supabase) return;
    setDeletingSlotId(slotId);
    try {
      const { error } = await supabase.from('time_slots').delete().eq('id', slotId);
      if (error) {
        showToast(
          'error',
          'Não foi possível excluir horário',
          'Verifique se já existem aulas vinculadas a este horário.'
        );
        return;
      }
      await onRefreshAll();
      showToast('success', 'Horário excluído');
    } finally {
      setDeletingSlotId(null);
    }
  };

  const handleDeleteTimeSlot = (slotId: string, label?: string) => {
    setConfirmDeleteTarget({ type: 'slot', id: slotId, label });
  };

  const tabs: { id: TabKey; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { id: 'catalogo', label: 'Catálogo por Setor', icon: <Layers className="h-4 w-4" /> },
    { id: 'labs', label: 'Laboratórios e Categorias', icon: <Building2 className="h-4 w-4" /> },
    { id: 'horarios', label: 'Turnos e Horários', icon: <Clock className="h-4 w-4" /> },
    { id: 'usuarios', label: 'Usuários', icon: <Shield className="h-4 w-4" />, adminOnly: true },
    { id: 'config', label: 'Preferências', icon: <Settings className="h-4 w-4" />, adminOnly: true },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Cadastros e Estrutura</h2>
            <p className="text-xs text-slate-500">
              Todos os itens são salvos diretamente no Supabase e sincronizados em tempo real.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="shrink-0 flex overflow-x-auto border-b border-slate-200 bg-slate-50 px-4">
          {tabs
            .filter((t) => !t.adminOnly || isAdmin)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  activeTab === t.id
                    ? 'border-slate-900 text-slate-900 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-6">
          {activeTab === 'catalogo' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Setor</label>
                  <div className="mt-1">
                    <SearchableSelect
                      size="lg"
                      ariaLabel="Setor"
                      value={selectedSectorId}
                      onChange={setSelectedSectorId}
                      options={[
                        ...sectors.map((s) => ({ value: s.id, label: s.nome })),
                        { value: 'global', label: 'Todos os setores (Global)' },
                      ]}
                      placeholder="Selecione o setor..."
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Tipo de cadastro
                  </label>
                  <div className="mt-1">
                    <SearchableSelect
                      size="lg"
                      ariaLabel="Tipo de cadastro"
                      value={selectedCatalogType}
                      onChange={(val) => setSelectedCatalogType(val as CatalogItemType)}
                      options={CATALOG_TYPES.map((ct) => ({ value: ct.id, label: ct.label }))}
                      placeholder="Selecione o tipo..."
                    />
                  </div>
                </div>
              </div>

              <form onSubmit={handleAddCatalog} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={newCatalogValue}
                  onChange={(e) => setNewCatalogValue(e.target.value)}
                  placeholder={
                    CATALOG_TYPES.find((c) => c.id === selectedCatalogType)?.placeholder
                  }
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingCatalog}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {savingCatalog ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Adicionar
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                {filteredCatalogItems.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    Nenhum registro cadastrado ainda para este setor e categoria.
                  </p>
                ) : (
                  filteredCatalogItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <span className="font-medium text-slate-800">{item.valor}</span>
                      <button
                        type="button"
                        disabled={deletingCatalogId === item.id}
                        onClick={() =>
                          setConfirmDeleteTarget({
                            type: 'catalog',
                            id: item.id,
                            label: item.valor,
                          })
                        }
                        aria-label={`Remover ${item.valor}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                      >
                        {deletingCatalogId === item.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'labs' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateLab}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-slate-900">Novo Laboratório</h3>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  <input
                    type="text"
                    required
                    value={labName}
                    onChange={(e) => setLabName(e.target.value)}
                    placeholder="Nome (ex.: Anatomia 8)"
                    className="sm:col-span-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                  <div className="sm:col-span-2">
                    <SearchableSelect
                      required
                      size="lg"
                      ariaLabel="Categoria do laboratório"
                      value={labCategoryId}
                      onChange={setLabCategoryId}
                      options={categories.map((c) => ({ value: c.id, label: c.nome }))}
                      placeholder="Selecione a categoria..."
                    />
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={labCapacity}
                    onChange={(e) => setLabCapacity(Number(e.target.value))}
                    placeholder="Cap."
                    className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={labFloor}
                    onChange={(e) => setLabFloor(e.target.value)}
                    placeholder="Andar (ex.: 3º Subsolo)"
                    className="sm:col-span-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                  {(() => {
                    const selectedCat = categories.find((c) => c.id === labCategoryId);
                    const fixedColor = getLabFixedColor(selectedCat?.sector_id, labName, labCategoryId);
                    return (
                      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                        <span className={`h-2.5 w-2.5 rounded-full ${fixedColor.dot} shrink-0 ring-1 ring-black/10`} />
                        <span className="truncate">{fixedColor.name}</span>
                      </div>
                    );
                  })()}
                  <button
                    type="submit"
                    disabled={savingLab}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {savingLab ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        Criar Lab
                      </>
                    )}
                  </button>
                </div>
              </form>

              <form
                onSubmit={handleCreateCategory}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-slate-900">Nova Categoria</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Nome da categoria"
                    className="sm:col-span-2 min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <SearchableSelect
                    size="lg"
                    ariaLabel="Setor da categoria"
                    value={catSectorId}
                    onChange={setCatSectorId}
                    options={sectors.map((s) => ({ value: s.id, label: s.nome }))}
                    placeholder="Selecione o setor..."
                  />
                  <button
                    type="submit"
                    disabled={savingCategory}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {savingCategory ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        Criar Categoria
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="px-4 py-2.5">Laboratório</th>
                      <th className="px-4 py-2.5">Categoria</th>
                      <th className="px-4 py-2.5">Andar / Cap.</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {labs.map((lab) => {
                      const cat = categoryMap.get(lab.category_id);
                      return (
                        <tr key={lab.id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{lab.nome}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{cat?.nome}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums">
                            {lab.andar || '—'} · {lab.capacidade} vagas
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleToggleLabActive(lab)}
                              className={`min-h-[34px] rounded-md border px-2.5 text-xs font-semibold ${
                                lab.ativo
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {lab.ativo ? 'Ativo (Desativar)' : 'Bloqueado (Reativar)'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'horarios' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateTimeSlot}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700">Turno</label>
                  <div className="mt-1">
                    <SearchableSelect
                      size="lg"
                      ariaLabel="Turno"
                      value={slotShift}
                      onChange={(val) => setSlotShift(val as ShiftId)}
                      options={[
                        { value: 'manha', label: 'Manhã' },
                        { value: 'tarde', label: 'Tarde' },
                        { value: 'noite', label: 'Noite' },
                      ]}
                      placeholder="Selecione o turno..."
                    />
                  </div>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700">Rótulo</label>
                  <input
                    type="text"
                    required
                    value={slotLabel}
                    onChange={(e) => setSlotLabel(e.target.value)}
                    placeholder="Ex.: Extra — 10:00"
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Horário</label>
                  <input
                    type="text"
                    required
                    value={slotTime}
                    onChange={(e) => setSlotTime(e.target.value)}
                    placeholder="10:00"
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={slotExtra}
                      onChange={(e) => setSlotExtra(e.target.checked)}
                    />
                    Extra
                  </label>
                  <button
                    type="submit"
                    disabled={savingSlot}
                    className="ml-auto min-h-[44px] inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {savingSlot ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        Incluir
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                {timeSlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-900">{slot.rotulo}</span>
                      <span className="ml-2 text-xs uppercase text-slate-500">
                        {slot.shift} · {slot.horario} {slot.extra ? '· Extra' : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={deletingSlotId === slot.id}
                      onClick={() => handleDeleteTimeSlot(slot.id, slot.rotulo)}
                      className="flex h-8 w-8 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      {deletingSlotId === slot.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'usuarios' && isAdmin && <UserManagementPanel />}

          {activeTab === 'config' && isAdmin && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                Realocação Automática de Laboratórios
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Quando habilitada, ao tentar agendar ou mover uma aula para um laboratório
                bloqueado/desativado, o sistema sugere imediatamente os laboratórios livres
                equivalentes do mesmo setor.
              </p>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4">
                <input
                  type="checkbox"
                  checked={autoReallocate}
                  onChange={async (e) => {
                    try {
                      await onToggleAutoReallocate(e.target.checked);
                      showToast('success', 'Configuração salva no Supabase');
                    } catch (err) {
                      showToast(
                        'error',
                        'Falha ao salvar configuração',
                        err instanceof Error ? err.message : ''
                      );
                    }
                  }}
                  className="h-4 w-4"
                />
                <span className="text-sm font-semibold text-slate-900">
                  Ativar sugestão de realocação automática
                </span>
              </label>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteTarget)}
        title={
          confirmDeleteTarget?.type === 'slot'
            ? 'Excluir horário?'
            : 'Excluir item do catálogo?'
        }
        description={
          confirmDeleteTarget?.label
            ? `Tem certeza que deseja excluir "${confirmDeleteTarget.label}"? Esta ação não pode ser desfeita.`
            : 'Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir"
        danger
        onConfirm={async () => {
          if (!confirmDeleteTarget) return;
          if (confirmDeleteTarget.type === 'slot') {
            await executeDeleteTimeSlot(confirmDeleteTarget.id);
          } else {
            setDeletingCatalogId(confirmDeleteTarget.id);
            try {
              await onDeleteCatalogItem(confirmDeleteTarget.id);
              showToast('success', 'Item removido');
            } catch (err) {
              showToast(
                'error',
                'Erro ao excluir',
                err instanceof Error ? err.message : ''
              );
            } finally {
              setDeletingCatalogId(null);
            }
          }
        }}
        onClose={() => setConfirmDeleteTarget(null)}
      />
    </div>
  );
}
