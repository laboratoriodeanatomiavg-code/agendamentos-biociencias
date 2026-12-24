import React, { useMemo, useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import type {
  Booking,
  BookingStatus,
  Lab,
  LabCategory,
  Sector,
  TimeSlot,
} from '../types';
import { getLabFixedColor, SHIFT_LABELS, type LabFixedColor } from '../utils/colorPalette';
import { formatWeekdayShortPT, getWeekDatesISO } from '../utils/dateUtils';
import { toUppercaseTitle, toTitleCase } from '../utils/textUtils';
import { ClassCard } from './ClassCard';

function parseSlotTimeMinutes(slot: TimeSlot): number {
  const source = `${slot.horario || ''} ${slot.rotulo || ''}`;
  const match = source.match(/(\d{1,2})\s*[:h]\s*(\d{2})/i);
  if (match) {
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isNaN(hours) && !Number.isNaN(minutes)) {
      return hours * 60 + minutes;
    }
  }
  return Number.MAX_SAFE_INTEGER;
}

function extractSlotDisplayTime(slot: TimeSlot): string {
  const raw = (slot.horario || slot.rotulo || '').trim();
  const match = raw.match(/(\d{1,2}:\d{2})/);
  if (match) return match[1];
  return raw.replace(/^extra\s*[—–\-·:]?\s*/i, '').trim();
}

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
  highlightedBookingId?: string | null;
  isLoading?: boolean;
  onCellCreate: (dateISO: string, timeSlotId: string, labId: string) => void;
  onEditBooking: (booking: Booking) => void;
  onDuplicateBooking: (booking: Booking) => void;
  onQuickStatusChange: (bookingId: string, status: BookingStatus) => void;
  onMoveBooking: (booking: Booking, targetDate: string, targetSlotId: string, targetLabId: string) => void;
  onOpenCronograma: (cronogramaId: string, download?: boolean) => void;
  onUpdatePresence: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onUpdateLabColor?: (labId: string, colorId: string) => Promise<void>;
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
  highlightedBookingId,
  isLoading,
  onCellCreate,
  onEditBooking,
  onDuplicateBooking,
  onQuickStatusChange,
  onMoveBooking,
  onOpenCronograma,
  onUpdatePresence,
}: ScheduleGridProps) {
  const [draggedBooking, setDraggedBooking] = useState<Booking | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);

  const getLabFixedColorForBooking = (b: Booking): LabFixedColor => {
    const lab = labById.get(b.lab_id);
    const cat = lab ? categoryById.get(lab.category_id) : undefined;
    const sector = cat ? sectorById.get(cat.sector_id) : undefined;
    return getLabFixedColor(
      sector?.id || cat?.sector_id || b.sector_id,
      lab?.nome || b.lab_nome,
      cat?.id || b.categoria
    );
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
    return bookings.filter((b) => {
      if (!visibleLabIds.has(b.lab_id)) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      return true;
    });
  }, [bookings, visibleLabIds, statusFilter]);

  const sortedTimeSlots = useMemo(() => {
    return [...timeSlots].sort((a, b) => {
      const aIsMonitoria = a.tipo === 'monitoria' ? 1 : 0;
      const bIsMonitoria = b.tipo === 'monitoria' ? 1 : 0;
      if (aIsMonitoria !== bIsMonitoria) return aIsMonitoria - bIsMonitoria;
      const timeDiff = parseSlotTimeMinutes(a) - parseSlotTimeMinutes(b);
      if (timeDiff !== 0) return timeDiff;
      return (a.ordem ?? 0) - (b.ordem ?? 0);
    });
  }, [timeSlots]);

  const renderSlotCellContent = (slot: TimeSlot) => {
    const shiftMeta = SHIFT_LABELS[slot.shift] || SHIFT_LABELS.manha;
    const isMonitoria = slot.tipo === 'monitoria';

    if (isMonitoria) {
      return (
        <span className="inline-block whitespace-nowrap text-[10px] sm:text-[11px] font-bold text-[#1E293B] bg-[#D9E2F3] px-1.5 py-0.5 rounded text-center border border-[#B4C6E7]">
          Monitoria - {slot.curso || 'Geral'}
        </span>
      );
    }

    const badgeText = slot.extra ? 'EXTRA' : shiftMeta.label.toUpperCase();
    const displayTime = extractSlotDisplayTime(slot);
    const pillLabel = displayTime ? `${badgeText} · ${displayTime}` : badgeText;

    return (
      <span
        className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white tabular-nums ${
          slot.extra ? 'bg-red-600' : shiftMeta.headerClass
        }`}
      >
        {pillLabel}
      </span>
    );
  };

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

  if (isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-16 text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#003B6D] border-t-transparent mb-3" />
        <p className="text-xs font-semibold text-slate-600">A carregar resultados da pesquisa...</p>
      </div>
    );
  }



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
        <div className="overflow-x-auto rounded-xl border border-[#B4C6E7] bg-white">
          <table className="w-full min-w-[920px] border-collapse">
            <thead>
              <tr className="border-b border-[#B4C6E7] bg-[#1F4E79] text-white">
                <th className="sticky left-0 z-20 w-32 min-w-[128px] sm:w-36 sm:min-w-[136px] border-r border-[#B4C6E7] bg-[#1F4E79] px-2.5 sm:px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap">
                  Turno / Horário
                </th>
                {weekDates.map((iso) => {
                  const isSelected = iso === selectedDate;
                  return (
                    <th
                      key={iso}
                      className={`border-r border-[#B4C6E7] px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-white last:border-r-0 ${
                        isSelected ? 'bg-[#254B82]' : 'bg-[#1F4E79]'
                      }`}
                    >
                      {formatWeekdayShortPT(iso)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedTimeSlots.map((slot, rowIndex) => {
                const isMonitoria = slot.tipo === 'monitoria';
                const isZebra = rowIndex % 2 === 1;
                return (
                  <tr key={slot.id} className={`border-b border-[#B4C6E7] last:border-b-0 align-top ${isZebra ? 'bg-[#F5F8FC]' : 'bg-white'} ${isMonitoria ? 'bg-[radial-gradient(#B4C6E7_1px,transparent_1px)] [background-size:8px_8px]' : ''}`}>
                    <td className="sticky left-0 z-10 border-r border-[#B4C6E7] px-2 sm:px-2.5 py-2.5 bg-[#D9E2F3] whitespace-nowrap">
                      {renderSlotCellContent(slot)}
                    </td>
                    {weekDates.map((iso) => {
                      const cellBookings = filteredBookings.filter(
                        (b) => b.data === iso && b.time_slot_id === slot.id
                      );
                      return (
                        <td
                          key={`${slot.id}-${iso}`}
                          className="min-h-[120px] border-r border-[#B4C6E7] p-2 last:border-r-0"
                        >
                          <div className="space-y-2">
                            {cellBookings.map((b) => (
                              <div key={b.id} className="space-y-1">
                                <ClassCard
                                  booking={b}
                                  canEdit={canEdit}
                                  hasCronograma={Boolean(
                                    b.cronograma_id && cronogramaIds.has(b.cronograma_id)
                                  )}
                                  labColor={getLabFixedColorForBooking(b)}
                                  labName={getLabNameForBooking(b)}
                                  sectorId={b.sector_id}
                                  isHighlighted={Boolean(highlightedBookingId && highlightedBookingId === b.id)}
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
                                className="no-print flex min-h-[34px] w-full items-center justify-center gap-1 rounded-lg border border-dashed border-[#B4C6E7] text-[11px] font-medium text-slate-500 hover:border-[#1F4E79] hover:bg-[#D9E2F3]/40 hover:text-[#1F4E79]"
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

  // Visão do Dia (colunas por laboratório com cores fixas do sistema, linhas por turno/horário)
  return (
    <div className="space-y-3">
      {dayBookingsCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B4C6E7] bg-white px-4 py-3 text-xs text-slate-700">
          <span className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-[#1F4E79]" />
            <strong>Nenhuma aula neste dia</strong> — clique em um horário vazio da grade para
            agendar.
          </span>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#B4C6E7] bg-white">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[#B4C6E7] bg-[#1F4E79] text-white">
              <th className="sticky left-0 z-20 w-32 min-w-[128px] sm:w-36 sm:min-w-[136px] border-r border-[#B4C6E7] bg-[#1F4E79] px-2.5 sm:px-3 py-3 text-left text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap">
                Turno / Horário
              </th>
              {visibleLabs.map((lab) => {
                const cat = categoryById.get(lab.category_id);
                const sector = cat ? sectorById.get(cat.sector_id) : undefined;
                // Paleta fixa do laboratório pelo sistema (Anatomia=Laranja, Biociências=Teal, Odonto=Fuchsia, EdFísica=Lime)
                const labColor = getLabFixedColor(sector?.id || cat?.sector_id, lab.nome, lab.category_id);
                return (
                  <th
                    key={lab.id}
                    className={`relative min-w-[230px] border-r border-[#B4C6E7] px-3 py-3 text-center align-top last:border-r-0 ${labColor.headerBg} border-t-2 ${labColor.border}`}
                  >
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <span
                        className="inline-block rounded-md px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-xs"
                        style={{ backgroundColor: labColor.hex }}
                      >
                        {toUppercaseTitle(lab.nome)}
                      </span>
                      <p className="mt-0.5 text-[11px] font-bold text-[#1E293B] text-center tabular-nums">
                        {toTitleCase(lab.andar || '3° Subsolo')}
                      </p>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {sortedTimeSlots.map((slot, rowIndex) => {
              const isMonitoria = slot.tipo === 'monitoria';
              const isZebra = rowIndex % 2 === 1;
              return (
                <tr key={slot.id} className={`border-b border-[#B4C6E7] last:border-b-0 align-top ${isZebra ? 'bg-[#F5F8FC]' : 'bg-white'} ${isMonitoria ? 'bg-[radial-gradient(#B4C6E7_1px,transparent_1px)] [background-size:8px_8px]' : ''}`}>
                  <td className="sticky left-0 z-10 border-r border-[#B4C6E7] px-2 sm:px-2.5 py-3 text-center bg-[#D9E2F3] whitespace-nowrap">
                    {renderSlotCellContent(slot)}
                  </td>

                  {visibleLabs.map((lab) => {
                    const cat = categoryById.get(lab.category_id);
                    const sector = cat ? sectorById.get(cat.sector_id) : undefined;
                    const labColor = getLabFixedColor(sector?.id || cat?.sector_id, lab.nome, lab.category_id);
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
                                labColor={labColor}
                                labName={getLabNameForBooking(booking)}
                                sectorId={sector?.id || cat?.sector_id || booking.sector_id}
                                isHighlighted={Boolean(highlightedBookingId && highlightedBookingId === booking.id)}
                                onEdit={onEditBooking}
                                onDuplicate={onDuplicateBooking}
                                onQuickStatusChange={onQuickStatusChange}
                                onUpdatePresence={onUpdatePresence}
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
