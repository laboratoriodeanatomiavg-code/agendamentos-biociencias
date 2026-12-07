import React, { useMemo, useState } from 'react';
import { CalendarPlus, Palette, Plus } from 'lucide-react';
import type {
  Booking,
  BookingStatus,
  Lab,
  LabCategory,
  Sector,
  TimeSlot,
} from '../types';
import { getColorTheme, SHIFT_LABELS } from '../utils/colorPalette';
import { formatWeekdayShortPT, getWeekDatesISO } from '../utils/dateUtils';
import { ClassCard } from './ClassCard';
import { ColorPickerPopover } from './ColorPickerPopover';

interface ScheduleGridProps {
  viewMode: 'day' | 'week';
  selectedDate: string;
  canEdit: boolean;
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  bookings: Booking[];
  cronogramaIds: Set<string>;
  selectedSectorId: string;
  selectedCategoryId: string;
  statusFilter: string;
  searchQuery: string;
  onCellCreate: (dateISO: string, timeSlotId: string, labId: string) => void;
  onEditBooking: (booking: Booking) => void;
  onDuplicateBooking: (booking: Booking) => void;
  onQuickStatusChange: (bookingId: string, status: BookingStatus) => void;
  onMoveBooking: (booking: Booking, targetDate: string, targetSlotId: string, targetLabId: string) => void;
  onOpenCronograma: (cronogramaId: string, download?: boolean) => void;
  onUpdatePresence: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onUpdateLabColor: (labId: string, colorId: string) => Promise<void>;
}

export function ScheduleGrid({
  viewMode,
  selectedDate,
  canEdit,
  sectors,
  categories,
  labs,
  timeSlots,
  bookings,
  cronogramaIds,
  selectedSectorId,
  selectedCategoryId,
  statusFilter,
  searchQuery,
  onCellCreate,
  onEditBooking,
  onDuplicateBooking,
  onQuickStatusChange,
  onMoveBooking,
  onOpenCronograma,
  onUpdatePresence,
  onUpdateLabColor,
}: ScheduleGridProps) {
  const [colorMenuLabId, setColorMenuLabId] = useState<string | null>(null);
  const [draggedBooking, setDraggedBooking] = useState<Booking | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);

  const getLabThemeForBooking = (b: Booking) => {
    const lab = labById.get(b.lab_id);
    const cat = lab ? categoryById.get(lab.category_id) : undefined;
    const sector = cat ? sectorById.get(cat.sector_id) : undefined;
    return getColorTheme(lab?.cor || cat?.cor || sector?.cor, lab?.category_id, sector?.id);
  };
  const getLabNameForBooking = (b: Booking) => {
    const lab = labById.get(b.lab_id);
    return lab?.nome || b.lab_nome;
  };

  const visibleLabs = useMemo(() => {
    return labs.filter((lab) => {
      if (!lab.ativo) return false;
      const cat = categoryById.get(lab.category_id);
      if (selectedSectorId !== 'all' && cat?.sector_id !== selectedSectorId) return false;
      if (selectedCategoryId !== 'all' && lab.category_id !== selectedCategoryId) return false;
      return true;
    });
  }, [labs, categoryById, selectedSectorId, selectedCategoryId]);

  const weekDates = useMemo(() => getWeekDatesISO(selectedDate), [selectedDate]);
  const visibleLabIds = useMemo(() => new Set(visibleLabs.map((l) => l.id)), [visibleLabs]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (!visibleLabIds.has(b.lab_id)) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (q) {
        const hay = [
          b.professor,
          b.disciplina,
          b.curso,
          b.turma,
          b.tema,
          b.aula,
          b.lab_nome,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, visibleLabIds, statusFilter, searchQuery]);

  const dayBookingsCount = useMemo(
    () => filteredBookings.filter((b) => b.data === selectedDate).length,
    [filteredBookings, selectedDate]
  );

  const handleDragStart = (e: React.DragEvent, booking: Booking) => {
    setDraggedBooking(booking);
    e.dataTransfer.setData('text/plain', booking.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropCell = (
    e: React.DragEvent,
    targetDate: string,
    targetSlotId: string,
    targetLabId: string
  ) => {
    e.preventDefault();
    setDropTargetKey(null);
    if (!canEdit || !draggedBooking) return;
    if (
      draggedBooking.data === targetDate &&
      draggedBooking.time_slot_id === targetSlotId &&
      draggedBooking.lab_id === targetLabId
    ) {
      setDraggedBooking(null);
      return;
    }
    const moving = draggedBooking;
    setDraggedBooking(null);
    onMoveBooking(moving, targetDate, targetSlotId, targetLabId);
  };

  if (visibleLabs.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm font-bold text-slate-900">
          Nenhum laboratório ativo para este filtro.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Altere o setor/categoria acima ou cadastre novos laboratórios na tela de Cadastros.
        </p>
      </div>
    );
  }

  if (viewMode === 'week') {
    return (
      <div className="space-y-3">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[920px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="sticky left-0 z-20 w-36 border-r border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                  Turno / Horário
                </th>
                {weekDates.map((iso) => {
                  const isSelected = iso === selectedDate;
                  return (
                    <th
                      key={iso}
                      className={`border-r border-slate-200 px-3 py-3 text-left text-xs font-bold uppercase tracking-wider last:border-r-0 ${
                        isSelected ? 'bg-amber-50 text-amber-950' : 'text-slate-700'
                      }`}
                    >
                      {formatWeekdayShortPT(iso)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {timeSlots.map((slot) => {
                const shiftMeta = SHIFT_LABELS[slot.shift] || SHIFT_LABELS.manha;
                return (
                  <tr key={slot.id} className="border-b border-slate-200 last:border-b-0 align-top">
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-white p-2.5">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${shiftMeta.headerClass}`}
                      >
                        {shiftMeta.label}
                      </span>
                      <p className="mt-1.5 font-mono text-xs font-semibold text-slate-800 tabular-nums">
                        {slot.rotulo}
                      </p>
                    </td>
                    {weekDates.map((iso) => {
                      const cellBookings = filteredBookings.filter(
                        (b) => b.data === iso && b.time_slot_id === slot.id
                      );
                      return (
                        <td
                          key={`${slot.id}-${iso}`}
                          className="min-h-[120px] border-r border-slate-200 p-2 last:border-r-0 bg-white"
                        >
                          <div className="space-y-2">
                            {cellBookings.map((b) => (
                              <div key={b.id} className="space-y-1">
                                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                  {b.lab_nome}
                                </span>
                                <ClassCard
                                  booking={b}
                                  canEdit={canEdit}
                                  hasCronograma={Boolean(
                                    b.cronograma_id && cronogramaIds.has(b.cronograma_id)
                                  )}
                                  labTheme={getLabThemeForBooking(b)}
                                  labName={getLabNameForBooking(b)}
                                  onEdit={onEditBooking}
                                  onDuplicate={onDuplicateBooking}
                                  onQuickStatusChange={onQuickStatusChange}
                                  onUpdatePresence={onUpdatePresence}
                                  onOpenCronograma={onOpenCronograma}
                                  onDragStart={handleDragStart}
                                />
                              </div>
                            ))}
                            {canEdit && visibleLabs[0] && (
                              <button
                                type="button"
                                onClick={() => onCellCreate(iso, slot.id, visibleLabs[0].id)}
                                className="no-print flex min-h-[34px] w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-200 text-[11px] font-medium text-slate-400 hover:border-slate-400 hover:bg-slate-50 hover:text-slate-700"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Agendar
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Visão do Dia (colunas por laboratório, linhas por turno/horário)
  return (
    <div className="space-y-3">
      {dayBookingsCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-slate-500" />
            <strong>Nenhuma aula neste dia</strong> — clique em um horário vazio da grade para
            agendar.
          </span>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th className="sticky left-0 z-20 w-36 min-w-[140px] border-r border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                Turno / Horário
              </th>
              {visibleLabs.map((lab) => {
                const cat = categoryById.get(lab.category_id);
                const sector = cat ? sectorById.get(cat.sector_id) : undefined;
                const theme = getColorTheme(lab.cor || cat?.cor || sector?.cor, lab.category_id, sector?.id);
                return (
                  <th
                    key={lab.id}
                    className={`relative min-w-[230px] border-r border-slate-200 px-3 py-2.5 text-left align-top last:border-r-0 ${theme.headerBg}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${theme.dot}`} />
                          <span className={`truncate text-xs font-bold ${theme.headerText}`}>
                            {lab.nome}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600 tabular-nums">
                          {lab.andar || 'Andar Principal'}
                        </p>
                      </div>

                      {canEdit && (
                        <div className="relative no-print">
                          <button
                            type="button"
                            onClick={() =>
                              setColorMenuLabId((cur) => (cur === lab.id ? null : lab.id))
                            }
                            aria-label={`Cor de ${lab.nome}`}
                            title="Alterar cor do laboratório"
                            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-slate-900"
                          >
                            <Palette className="h-3.5 w-3.5" />
                          </button>
                          <ColorPickerPopover
                            open={colorMenuLabId === lab.id}
                            currentColor={theme.id}
                            onSelect={(colorId) => void onUpdateLabColor(lab.id, colorId)}
                            onClose={() => setColorMenuLabId(null)}
                          />
                        </div>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {timeSlots.map((slot) => {
              const shiftMeta = SHIFT_LABELS[slot.shift] || SHIFT_LABELS.manha;
              return (
                <tr key={slot.id} className="border-b border-slate-200 last:border-b-0 align-top">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-white p-3">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${shiftMeta.headerClass}`}
                    >
                      {shiftMeta.label}
                    </span>
                    <p className="mt-1.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {slot.rotulo}
                    </p>
                    {slot.extra && (
                      <span className="mt-0.5 block text-[10px] font-medium text-slate-500">
                        Horário extra
                      </span>
                    )}
                  </td>

                  {visibleLabs.map((lab) => {
                    const cellKey = `${slot.id}__${lab.id}`;
                    const cellBookings = filteredBookings.filter(
                      (b) =>
                        b.data === selectedDate &&
                        b.time_slot_id === slot.id &&
                        b.lab_id === lab.id
                    );
                    const isOver = dropTargetKey === cellKey;

                    return (
                      <td
                        key={cellKey}
                        onDragOver={(e) => {
                          if (!canEdit || !draggedBooking) return;
                          e.preventDefault();
                          setDropTargetKey(cellKey);
                        }}
                        onDragLeave={() => {
                          if (dropTargetKey === cellKey) setDropTargetKey(null);
                        }}
                        onDrop={(e) => handleDropCell(e, selectedDate, slot.id, lab.id)}
                        className={`min-h-[126px] border-r border-slate-200 p-2 last:border-r-0 transition-colors ${
                          isOver ? 'bg-amber-50/80 ring-2 ring-inset ring-amber-400' : 'bg-white'
                        }`}
                      >
                        <div className="flex flex-col gap-2">
                          {cellBookings.map((booking) => (
                            <div key={booking.id}>
                              <ClassCard
                                booking={booking}
                                canEdit={canEdit}
                                hasCronograma={Boolean(
                                  booking.cronograma_id && cronogramaIds.has(booking.cronograma_id)
                                )}
                                labTheme={getLabThemeForBooking(booking)}
                                labName={getLabNameForBooking(booking)}
                                onEdit={onEditBooking}
                                onDuplicate={onDuplicateBooking}
                                onQuickStatusChange={onQuickStatusChange}
                                onOpenCronograma={onOpenCronograma}
                                onDragStart={handleDragStart}
                              />
                            </div>
                          ))}

                          {canEdit &&
                            cellBookings.every((b) => b.status === 'cancelada') && (
                              <button
                                type="button"
                                onClick={() => onCellCreate(selectedDate, slot.id, lab.id)}
                                className="no-print flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-200 text-xs font-medium text-slate-400 hover:border-slate-400 hover:bg-slate-50 hover:text-slate-700"
                              >
                                <Plus className="h-4 w-4" />
                                Agendar
                              </button>
                            )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
