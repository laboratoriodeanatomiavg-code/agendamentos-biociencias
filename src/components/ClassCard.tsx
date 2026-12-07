import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, FileSpreadsheet, Package, Users, X, XCircle } from 'lucide-react';
import type { Booking, BookingStatus } from '../types';
import { BOOKING_STATUS_OPTIONS, getColorTheme, getLabBorderLeftClass, getStatusStyle, type ColorTheme } from '../utils/colorPalette';

interface ClassCardProps {
  booking: Booking;
  canEdit: boolean;
  hasCronograma: boolean;
  labTheme?: ColorTheme;
  labName?: string;
  onEdit: (booking: Booking) => void;
  onQuickStatusChange: (bookingId: string, status: BookingStatus) => void;
  onUpdatePresence?: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onOpenCronograma: (cronogramaId: string, download?: boolean) => void;
  onDuplicate?: (booking: Booking) => void;
  onDragStart?: (e: React.DragEvent, booking: Booking) => void;
}

function formatFullDateTime(isoString?: string | null): string {
  if (!isoString) return '—';
  try {
    const dt = new Date(isoString);
    if (isNaN(dt.getTime())) return '—';
    const dateStr = dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = dt.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    return `${dateStr} às ${timeStr}`;
  } catch {
    return '—';
  }
}

export function ClassCard({
  booking,
  canEdit,
  hasCronograma,
  labTheme,
  labName,
  onEdit,
  onQuickStatusChange,
  onUpdatePresence,
  onOpenCronograma,
  onDuplicate,
  onDragStart,
}: ClassCardProps) {
  const statusStyle = getStatusStyle(booking.status);
  const displayTheme = (booking.tema || booking.aula || '').trim();
  const displayProfessor = booking.professor.trim() || 'Professor não informado';
  const [cronogramaMenuOpen, setCronogramaMenuOpen] = useState(false);

  const secondaryDetails = [
    booking.disciplina,
    booking.curso,
    booking.turma,
    booking.periodo_academico || booking.periodo,
  ]
    .filter(Boolean)
    .map((item) => String(item).trim())
    .filter(Boolean)
    .join(' · ');

  const borderLeftClass = labTheme ? getLabBorderLeftClass(labTheme.id) : 'border-l-slate-400';

  const getStatusCardConfig = (status: BookingStatus) => {
    switch (status) {
      case 'agendada':
        return {
          bg: 'bg-blue-100/85',
          border: 'border-blue-300',
          textMain: 'text-blue-950',
          textSecondary: 'text-blue-900/90',
          lineThrough: '',
        };
      case 'confirmada':
        return {
          bg: 'bg-emerald-100/85',
          border: 'border-emerald-300',
          textMain: 'text-emerald-950',
          textSecondary: 'text-emerald-900/90',
          lineThrough: '',
        };
      case 'em_verificacao':
        return {
          bg: 'bg-amber-100/90',
          border: 'border-amber-300',
          textMain: 'text-amber-950',
          textSecondary: 'text-amber-900/90',
          lineThrough: '',
        };
      case 'cancelada':
        return {
          bg: 'bg-rose-100/85',
          border: 'border-rose-300',
          textMain: 'text-rose-950',
          textSecondary: 'text-rose-900/90',
          lineThrough: 'line-through opacity-85',
        };
      default:
        return {
          bg: 'bg-slate-100/80',
          border: 'border-slate-300',
          textMain: 'text-slate-950',
          textSecondary: 'text-slate-700',
          lineThrough: '',
        };
    }
  };

  const statusConfig = getStatusCardConfig(booking.status);

  return (
    <div
      draggable={canEdit}
      onDragStart={(e) => onDragStart?.(e, booking)}
      onClick={() => onEdit(booking)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onEdit(booking);
        }
      }}
      title={booking.updated_by ? `Última alteração por ${booking.updated_by} em ${formatFullDateTime(booking.updated_at)}` : undefined}
      className={`group relative flex flex-col gap-1.5 rounded-lg border ${statusConfig.border} ${statusConfig.bg} p-2.5 text-left transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-900 print-break-inside-avoid border-l-4 ${borderLeftClass} shadow-2xs`}
    >
      {labName && (
        <div className={`flex items-center gap-1.5 text-[11px] font-semibold ${statusConfig.textMain} pb-1 border-b border-black/5`}>
          <span className={`h-2 w-2 rounded-full ${labTheme?.dot || 'bg-slate-500'} shrink-0`} />
          <span className="truncate">{labName}</span>
        </div>
      )}

      {/* Linha 1: Nome do professor em negrito */}
      <div className="flex items-start justify-between gap-2">
        <p className={`text-xs font-bold ${statusConfig.textMain} ${statusConfig.lineThrough} leading-snug break-words`}>
          {displayProfessor}
        </p>

        <div
          className="flex shrink-0 items-center gap-1 no-print"
          onClick={(e) => e.stopPropagation()}
        >
          {hasCronograma && booking.cronograma_id && (
            <div className="relative">
              <button
                type="button"
                title="Opções do cronograma"
                aria-label="Opções do cronograma"
                onClick={() => setCronogramaMenuOpen((v) => !v)}
                className="flex h-6 w-6 items-center justify-center rounded border border-slate-300/80 bg-white text-slate-700 hover:bg-slate-900 hover:text-white shadow-xs"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
              </button>
              {cronogramaMenuOpen && (
                <div className="absolute right-0 top-7 z-40 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg text-xs">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCronogramaMenuOpen(false);
                      onOpenCronograma(booking.cronograma_id!, false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-slate-100 font-medium text-slate-800"
                  >
                    Visualizar no Navegador
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCronogramaMenuOpen(false);
                      onOpenCronograma(booking.cronograma_id!, true);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-slate-100 font-medium text-slate-800 border-t border-slate-100"
                  >
                    Baixar Arquivo
                  </button>
                </div>
              )}
            </div>
          )}
          {canEdit && onDuplicate && (
            <button
              type="button"
              title="Duplicar aula"
              aria-label="Duplicar aula"
              onClick={() => onDuplicate(booking)}
              className="flex h-6 w-6 items-center justify-center rounded border border-slate-300/80 bg-white text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-100 shadow-xs"
            >
              <Copy className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Linha 2: Tema / Conteúdo da Aula em destaque */}
      {displayTheme ? (
        <p className={`text-xs font-bold ${statusConfig.textMain} ${statusConfig.lineThrough} leading-snug break-words`}>
          {displayTheme}
        </p>
      ) : (
        <p className={`text-xs font-medium italic opacity-60 ${statusConfig.textMain} ${statusConfig.lineThrough} leading-snug break-words`}>
          Tema não informado
        </p>
      )}

      {/* Linha 3: Disciplina · Curso · Turma · Período */}
      {secondaryDetails && (
        <p className={`text-[11px] ${statusConfig.textSecondary} ${statusConfig.lineThrough} leading-snug break-words`}>
          {secondaryDetails}
        </p>
      )}

      {/* Rodapé: Quantidade de alunos, materiais e botões diretos de status */}
      <div className="mt-1 flex items-center justify-between gap-2 border-t border-black/5 pt-1.5">
        <div className={`flex items-center gap-2 text-[11px] ${statusConfig.textSecondary} tabular-nums`}>
          {booking.qtd_alunos > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <Users className="h-3 w-3" />
              {booking.qtd_alunos}
            </span>
          )}
          {booking.materiais && booking.materiais.length > 0 && (
            <span
              className="inline-flex items-center gap-0.5"
              title={booking.materiais.join(', ')}
            >
              <Package className="h-3 w-3" />
              {booking.materiais.length}
            </span>
          )}
          <span className={`font-semibold ${statusStyle.textClass}`}>
            {statusStyle.shortLabel}
          </span>
        </div>

        {canEdit && (
          <div
            className="flex items-center gap-1 no-print"
            onClick={(e) => e.stopPropagation()}
            aria-label="Alterar status rápido"
          >
            {BOOKING_STATUS_OPTIONS.map((opt) => {
              const selected = booking.status === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={`Marcar como ${opt.label}`}
                  aria-label={`Marcar como ${opt.label}`}
                  onClick={() => onQuickStatusChange(booking.id, opt.id)}
                  className={`h-3.5 w-3.5 rounded-full transition-transform ${opt.dotClass} ${
                    selected
                      ? `ring-2 ring-offset-1 ${opt.ringClass} scale-110`
                      : 'opacity-55 hover:opacity-100 hover:scale-110'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Linha de Presença (Check-in) */}
      <div className={`flex items-center justify-between gap-1 text-[11px] pt-1 border-t ${statusConfig.border}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1">
          {booking.status_presenca === 'presente' ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded font-semibold" title="Presença Confirmada">
              <CheckCircle2 className="h-3 w-3 text-emerald-700" /> Presente
            </span>
          ) : booking.status_presenca === 'falta' ? (
            <span className="inline-flex items-center gap-1 text-rose-700 bg-rose-100/80 px-1.5 py-0.5 rounded font-semibold" title="Falta Marcada">
              <XCircle className="h-3 w-3 text-rose-700" /> Falta
            </span>
          ) : null}
        </div>

        {canEdit && onUpdatePresence && (
          <div className="flex items-center gap-1 no-print">
            <button
              type="button"
              title="Confirmar Presença"
              onClick={() => onUpdatePresence(booking.id, 'presente')}
              className={`px-1.5 py-0.5 rounded font-semibold text-[10px] inline-flex items-center gap-0.5 ${
                booking.status_presenca === 'presente'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white text-emerald-800 hover:bg-emerald-50 border border-emerald-300 shadow-xs'
              }`}
            >
              <Check className="h-2.5 w-2.5" /> Confirmar
            </button>
            <button
              type="button"
              title="Marcar Falta"
              onClick={() => onUpdatePresence(booking.id, 'falta')}
              className={`px-1.5 py-0.5 rounded font-semibold text-[10px] inline-flex items-center gap-0.5 ${
                booking.status_presenca === 'falta'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-white text-rose-800 hover:bg-rose-50 border border-rose-300 shadow-xs'
              }`}
            >
              <X className="h-2.5 w-2.5" /> Falta
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
