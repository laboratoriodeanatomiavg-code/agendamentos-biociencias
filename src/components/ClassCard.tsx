import React from 'react';
import { BookOpen, Copy, FileSpreadsheet, Package, Users } from 'lucide-react';
import type { Booking, BookingStatus } from '../types';
import { BOOKING_STATUS_OPTIONS, getStatusStyle } from '../utils/colorPalette';

interface ClassCardProps {
  booking: Booking;
  canEdit: boolean;
  hasCronograma: boolean;
  onEdit: (booking: Booking) => void;
  onQuickStatusChange: (bookingId: string, status: BookingStatus) => void;
  onOpenCronograma: (cronogramaId: string) => void;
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
  onEdit,
  onQuickStatusChange,
  onOpenCronograma,
  onDuplicate,
  onDragStart,
}: ClassCardProps) {
  const statusStyle = getStatusStyle(booking.status);
  const displayTheme = booking.tema || booking.aula || '';
  const displayProfessor = booking.professor.trim() || 'Professor não informado';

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
      className={`group relative flex flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-900 print-break-inside-avoid ${statusStyle.cardClass}`}
    >
      {/* Linha 1: Nome do professor em negrito (uma única vez, bem visível) + ações rápidas */}
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-bold text-slate-950 leading-snug break-words">
          {displayProfessor}
        </p>

        <div
          className="flex shrink-0 items-center gap-1 no-print"
          onClick={(e) => e.stopPropagation()}
        >
          {hasCronograma && booking.cronograma_id && (
            <button
              type="button"
              title="Abrir cronograma vinculado"
              aria-label="Abrir cronograma vinculado"
              onClick={() => onOpenCronograma(booking.cronograma_id!)}
              className="flex h-6 w-6 items-center justify-center rounded border border-slate-300/80 bg-white text-slate-700 hover:bg-slate-900 hover:text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
            </button>
          )}
          {canEdit && onDuplicate && (
            <button
              type="button"
              title="Duplicar aula"
              aria-label="Duplicar aula"
              onClick={() => onDuplicate(booking)}
              className="flex h-6 w-6 items-center justify-center rounded border border-slate-300/80 bg-white text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-100"
            >
              <Copy className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Linha 2: Disciplina com espaço dedicado */}
      {booking.disciplina && (
        <p className="text-xs font-semibold text-slate-800 leading-snug break-words flex items-start gap-1">
          <BookOpen className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
          <span>{booking.disciplina}</span>
        </p>
      )}

      {/* Linha 3: Curso / Turma / Período */}
      {(booking.curso || booking.turma || booking.periodo_academico) && (
        <p className="text-[11px] text-slate-600 leading-snug">
          {[booking.curso, booking.turma, booking.periodo_academico].filter(Boolean).join(' · ')}
        </p>
      )}

      {/* Linha 4: Tema / Conteúdo */}
      {displayTheme && (
        <p className="text-[11px] text-slate-700 leading-snug line-clamp-2">{displayTheme}</p>
      )}

      {/* Rodapé: Quantidade de alunos, materiais e botões diretos de status */}
      <div className="mt-1 flex items-center justify-between gap-2 border-t border-black/5 pt-1.5">
        <div className="flex items-center gap-2 text-[11px] text-slate-600 tabular-nums">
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
    </div>
  );
}
