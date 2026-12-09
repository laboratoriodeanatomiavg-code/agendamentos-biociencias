import React, { useState } from 'react';
import { CheckCircle2, Copy, FileSpreadsheet, Package, Users, XCircle } from 'lucide-react';
import type { Booking, BookingStatus } from '../types';
import {
  BOOKING_STATUS_OPTIONS,
  getLabFixedColor,
  getStatusStyle,
  type ColorTheme,
  type LabFixedColor,
} from '../utils/colorPalette';

interface ClassCardProps {
  booking: Booking;
  canEdit: boolean;
  hasCronograma: boolean;
  labColor?: LabFixedColor;
  labTheme?: ColorTheme;
  labName?: string;
  sectorId?: string;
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
  labColor,
  labName,
  sectorId,
  onEdit,
  onQuickStatusChange,
  onOpenCronograma,
  onDuplicate,
  onDragStart,
}: ClassCardProps) {
  const statusStyle = getStatusStyle(booking.status);
  const displayTheme = (booking.tema || booking.aula || '').trim();
  const displayProfessor = booking.professor.trim() || 'Professor não informado';
  const [cronogramaMenuOpen, setCronogramaMenuOpen] = useState(false);

  // Cor fixa do laboratório pelo setor ou nome
  const activeLabColor: LabFixedColor =
    (labColor && labColor.hex && labColor.borderLeft ? labColor : null) ||
    getLabFixedColor(
      sectorId || booking.sector_id,
      labName || booking.lab_nome,
      booking.categoria
    );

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

  // 1. Cores de Status: Fundo pastel + texto escuro (text-*-950)
  const getStatusCardConfig = (status: BookingStatus) => {
    switch (status) {
      case 'agendada':
        return {
          bg: 'bg-blue-200',
          border: 'border-blue-400',
          textColor: 'text-blue-950',
          textMain: 'text-blue-950',
          textSecondary: 'text-blue-950/80',
          themeLineThrough: '',
        };
      case 'confirmada':
        return {
          bg: 'bg-emerald-200',
          border: 'border-emerald-400',
          textColor: 'text-emerald-950',
          textMain: 'text-emerald-950',
          textSecondary: 'text-emerald-950/80',
          themeLineThrough: '',
        };
      case 'em_verificacao':
      case ('atencao' as any):
        return {
          bg: 'bg-amber-200',
          border: 'border-amber-400',
          textColor: 'text-amber-950',
          textMain: 'text-amber-950',
          textSecondary: 'text-amber-950/80',
          themeLineThrough: '',
        };
      case 'cancelada':
        return {
          bg: 'bg-rose-200',
          border: 'border-rose-400',
          textColor: 'text-rose-950',
          textMain: 'text-rose-950',
          textSecondary: 'text-rose-950/80',
          themeLineThrough: 'line-through',
        };
      default:
        return {
          bg: 'bg-slate-200',
          border: 'border-slate-400',
          textColor: 'text-slate-950',
          textMain: 'text-slate-950',
          textSecondary: 'text-slate-950/80',
          themeLineThrough: '',
        };
    }
  };

  const statusConfig = getStatusCardConfig(booking.status);
  const isCanceled = booking.status === 'cancelada';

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
      style={{
        borderLeftColor: activeLabColor.hex,
        borderLeftWidth: '4px',
        borderLeftStyle: 'solid',
      }}
      className={`group relative flex flex-col gap-1.5 rounded-lg border border-l-4 ${statusConfig.border} ${statusConfig.bg} ${statusConfig.textColor} ${activeLabColor.borderLeft} !border-l-4 ${activeLabColor.borderLeft ? `!${activeLabColor.borderLeft}` : ''} p-2.5 text-left transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-900 print-break-inside-avoid shadow-2xs`}
    >
      {/* Cabeçalho do Card (quando o nome do laboratório é exibido, ex: visão semanal) */}
      {labName && (
        <div className={`flex items-center gap-1.5 text-[11px] font-bold ${statusConfig.textMain} pb-1 border-b ${statusConfig.border}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${activeLabColor.dot} shrink-0 ring-1 ring-black/10`} />
          <span className="truncate">{labName}</span>
        </div>
      )}

      {/* Linha 1: Nome do professor em negrito */}
      <div className="flex items-start justify-between gap-2">
        <p className={`text-xs font-bold ${statusConfig.textMain} ${isCanceled ? 'line-through opacity-85' : ''} leading-snug break-words`}>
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
        <p className={`text-xs font-bold ${statusConfig.textMain} ${statusConfig.themeLineThrough} leading-snug break-words`}>
          {displayTheme}
        </p>
      ) : (
        <p className={`text-xs font-medium italic opacity-75 ${statusConfig.textMain} ${statusConfig.themeLineThrough} leading-snug break-words`}>
          Tema não informado
        </p>
      )}

      {/* Linha 3: Disciplina · Curso · Turma · Período */}
      {secondaryDetails && (
        <p className={`text-[11px] ${statusConfig.textSecondary} ${isCanceled ? 'line-through opacity-75' : ''} leading-snug break-words`}>
          {secondaryDetails}
        </p>
      )}

      {/* Rodapé: Quantidade de alunos, materiais e botões diretos de status */}
      <div className={`mt-1 flex items-center justify-between gap-2 border-t ${statusConfig.border} pt-1.5`}>
        <div className={`flex items-center gap-2 text-[11px] ${statusConfig.textSecondary} tabular-nums`}>
          {booking.qtd_alunos > 0 && (
            <span className="inline-flex items-center gap-0.5 font-medium">
              <Users className="h-3 w-3" />
              {booking.qtd_alunos}
            </span>
          )}
          {booking.materiais && booking.materiais.length > 0 && (
            <span
              className="inline-flex items-center gap-0.5 font-medium"
              title={booking.materiais.join(', ')}
            >
              <Package className="h-3 w-3" />
              {booking.materiais.length}
            </span>
          )}
          <span className={`font-bold ${statusStyle.textClass}`}>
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
                      ? `ring-2 ring-offset-1 ${opt.ringClass} scale-110 shadow-xs`
                      : 'opacity-55 hover:opacity-100 hover:scale-110'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Indicação de Presença (apenas se confirmada ou falta marcada) */}
      {(booking.status_presenca === 'presente' || booking.status_presenca === 'falta') && (
        <div className={`flex items-center gap-1 text-[11px] pt-1 border-t ${statusConfig.border}`}>
          {booking.status_presenca === 'presente' ? (
            <span className="inline-flex items-center gap-1 text-emerald-950 bg-emerald-200/90 px-1.5 py-0.5 rounded font-semibold text-[10px]" title="Presença Confirmada">
              <CheckCircle2 className="h-3 w-3 text-emerald-700 shrink-0" /> Presente
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-950 bg-rose-200/90 px-1.5 py-0.5 rounded font-semibold text-[10px]" title="Falta Marcada">
              <XCircle className="h-3 w-3 text-rose-700 shrink-0" /> Falta
            </span>
          )}
        </div>
      )}
    </div>
  );
}
