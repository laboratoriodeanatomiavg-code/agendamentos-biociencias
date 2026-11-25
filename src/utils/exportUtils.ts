import * as XLSX from 'xlsx';
import type { Booking, Sector, TimeSlot } from '../types';
import { formatDateShortPT } from './dateUtils';
import { getStatusStyle, SHIFT_LABELS } from './colorPalette';

export interface ExportFilters {
  mode: 'periodo' | 'setor' | 'professor';
  bookings: Booking[];
  sectors: Sector[];
  timeSlots: TimeSlot[];
  fileNameSuffix?: string;
}

export function exportBookingsToExcel({
  mode,
  bookings,
  sectors,
  timeSlots,
  fileNameSuffix,
}: ExportFilters): void {
  const sectorMap = new Map(sectors.map((s) => [s.id, s.nome]));
  const slotMap = new Map(timeSlots.map((t) => [t.id, t]));

  const sorted = [...bookings].sort((a, b) => {
    if (a.data !== b.data) return a.data.localeCompare(b.data);
    const sa = slotMap.get(a.time_slot_id)?.ordem ?? 99;
    const sb = slotMap.get(b.time_slot_id)?.ordem ?? 99;
    if (sa !== sb) return sa - sb;
    return a.lab_nome.localeCompare(b.lab_nome);
  });

  const toRow = (b: Booking) => {
    const slot = slotMap.get(b.time_slot_id);
    return {
      Data: formatDateShortPT(b.data),
      Turno: SHIFT_LABELS[b.shift]?.label || b.shift,
      Horario: slot?.rotulo || b.time_slot_id,
      Setor: sectorMap.get(b.sector_id) || b.sector_id,
      Laboratorio: b.lab_nome,
      Professor: b.professor || '—',
      Disciplina: b.disciplina || '—',
      Curso: b.curso || '—',
      Turma: b.turma || '—',
      Periodo: b.periodo_academico || b.periodo || '—',
      Tema_Aula: b.tema || b.aula || '—',
      Qtd_Alunos: b.qtd_alunos || 0,
      Status: getStatusStyle(b.status).label,
      Materiais: (b.materiais || []).join('; '),
      Observacoes: b.observacoes || '',
    };
  };

  const wb = XLSX.utils.book_new();

  if (mode === 'professor') {
    const byProf = new Map<string, Booking[]>();
    for (const b of sorted) {
      const key = (b.professor || 'Sem professor').trim();
      const list = byProf.get(key) || [];
      list.push(b);
      byProf.set(key, list);
    }

    const summaryRows = Array.from(byProf.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([prof, list]) => {
        const active = list.filter((x) => x.status !== 'cancelada');
        return {
          Professor: prof,
          Total_Aulas_Ativas: active.length,
          Confirmadas: active.filter((x) => x.status === 'confirmada').length,
          Agendadas: active.filter((x) => x.status === 'agendada').length,
          Em_Verificacao: active.filter((x) => x.status === 'em_verificacao').length,
          Canceladas: list.filter((x) => x.status === 'cancelada').length,
        };
      });

    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Professores');

    const detailRows = [...sorted]
      .sort((a, b) => (a.professor || '').localeCompare(b.professor || '') || a.data.localeCompare(b.data))
      .map(toRow);
    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Aulas por Professor');
  } else if (mode === 'setor') {
    const bySector = new Map<string, Booking[]>();
    for (const b of sorted) {
      const list = bySector.get(b.sector_id) || [];
      list.push(b);
      bySector.set(b.sector_id, list);
    }

    if (bySector.size === 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([]), 'Agenda');
    } else {
      for (const [secId, list] of bySector.entries()) {
        const rawName = (sectorMap.get(secId) || secId).replace(/[\\/?*[\]:]/g, '').slice(0, 28);
        const ws = XLSX.utils.json_to_sheet(list.map(toRow));
        XLSX.utils.book_append_sheet(wb, ws, rawName || 'Setor');
      }
    }
  } else {
    const ws = XLSX.utils.json_to_sheet(sorted.map(toRow));
    XLSX.utils.book_append_sheet(wb, ws, 'Agenda do Periodo');
  }

  const stamp = fileNameSuffix || new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `agenda_laboratorios_${mode}_${stamp}.xlsx`);
}
