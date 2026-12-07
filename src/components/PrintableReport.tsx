import React from 'react';
import type { Booking, Lab, LabCategory, Sector, TimeSlot } from '../types';
import { formatDateShortPT } from '../utils/dateUtils';
import { getStatusStyle, SHIFT_LABELS } from '../utils/colorPalette';

interface PrintableReportProps {
  mode: 'periodo' | 'setor' | 'professor';
  bookings: Booking[];
  sectors: Sector[];
  timeSlots: TimeSlot[];
  labs: Lab[];
  categories: LabCategory[];
  selectedSectorId: string;
  selectedDate: string;
}

export function PrintableReport({
  mode,
  bookings,
  sectors,
  timeSlots,
  labs,
  categories,
  selectedSectorId,
  selectedDate,
}: PrintableReportProps) {
  const sectorMap = new Map(sectors.map((s) => [s.id, s.nome]));
  const slotMap = new Map(timeSlots.map((t) => [t.id, t]));
  const sectorName = selectedSectorId === 'all' ? 'Todos os Setores / Geral' : sectorMap.get(selectedSectorId) || selectedSectorId;
  const nowFormatted = new Date().toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const activeBookings = bookings.filter((b) => b.status !== 'cancelada');
  const sorted = [...activeBookings].sort((a, b) => {
    if (a.data !== b.data) return a.data.localeCompare(b.data);
    const sa = slotMap.get(a.time_slot_id)?.ordem ?? 99;
    const sb = slotMap.get(b.time_slot_id)?.ordem ?? 99;
    if (sa !== sb) return sa - sb;
    return a.lab_nome.localeCompare(b.lab_nome);
  });

  return (
    <div className="print-only hidden bg-white text-slate-900 p-8 font-sans">
      {/* Cabeçalho do Relatório Corporativo */}
      <div className="border-b-2 border-[#003B6D] pb-6 mb-6 flex items-start justify-between">
        <div>
          <div className="text-xs font-bold tracking-widest text-[#003B6D] uppercase mb-1">
            Universidade Nove de Julho — UNINOVE
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Relatório de Agendamento de Laboratórios
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Centro de Ciências da Saúde · Sistema de Gestão Acadêmica
          </p>
        </div>
        <div className="text-right text-xs text-slate-600 space-y-1">
          <div><strong className="text-slate-900">Emissão:</strong> {nowFormatted}</div>
          <div><strong className="text-slate-900">Filtro Setor:</strong> {sectorName}</div>
          <div><strong className="text-slate-900">Modo:</strong> {mode === 'periodo' ? 'Geral do Período' : mode === 'setor' ? 'Por Setor' : 'Por Professor'}</div>
          <div><strong className="text-slate-900">Total Aulas:</strong> {sorted.length}</div>
        </div>
      </div>

      {/* Conteúdo baseado no modo */}
      {mode === 'professor' ? (
        <div className="space-y-6">
          {(() => {
            const byProf = new Map<string, Booking[]>();
            for (const b of sorted) {
              const prof = (b.professor || 'Sem professor informado').trim();
              const list = byProf.get(prof) || [];
              list.push(b);
              byProf.set(prof, list);
            }
            const profEntries = Array.from(byProf.entries()).sort((a, b) => a[0].localeCompare(b[0]));

            if (profEntries.length === 0) {
              return <p className="text-sm text-slate-500 py-6 text-center">Nenhum registro encontrado para este relatório.</p>;
            }

            return profEntries.map(([prof, list]) => (
              <div key={prof} className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden mb-4">
                <div className="bg-[#003B6D]/10 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#003B6D]">{prof}</h3>
                  <span className="text-xs font-semibold text-slate-700">{list.length} aula(s) · {list.length * 2}h estimadas</span>
                </div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2">Data</th>
                      <th className="p-2">Horário</th>
                      <th className="p-2">Laboratório</th>
                      <th className="p-2">Disciplina</th>
                      <th className="p-2">Turma</th>
                      <th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {list.map((b) => {
                      const slot = slotMap.get(b.time_slot_id);
                      const st = getStatusStyle(b.status);
                      return (
                        <tr key={b.id} className="print-break-inside-avoid">
                          <td className="p-2 font-mono">{formatDateShortPT(b.data)}</td>
                          <td className="p-2">{slot?.rotulo || b.time_slot_id}</td>
                          <td className="p-2 font-semibold">{b.lab_nome}</td>
                          <td className="p-2">{b.disciplina || '—'}</td>
                          <td className="p-2">{b.turma || '—'}</td>
                          <td className={`p-2 font-semibold ${st.textClass}`}>{st.label}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ));
          })()}
        </div>
      ) : mode === 'setor' ? (
        <div className="space-y-6">
          {(() => {
            const bySec = new Map<string, Booking[]>();
            for (const b of sorted) {
              const list = bySec.get(b.sector_id) || [];
              list.push(b);
              bySec.set(b.sector_id, list);
            }
            const secEntries = Array.from(bySec.entries());

            if (secEntries.length === 0) {
              return <p className="text-sm text-slate-500 py-6 text-center">Nenhum registro encontrado para este relatório.</p>;
            }

            return secEntries.map(([secId, list]) => {
              const sName = sectorMap.get(secId) || secId;
              return (
                <div key={secId} className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden mb-4">
                  <div className="bg-[#003B6D]/10 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#003B6D]">Setor: {sName}</h3>
                    <span className="text-xs font-semibold text-slate-700">{list.length} aula(s)</span>
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
                      <tr>
                        <th className="p-2">Data</th>
                        <th className="p-2">Turno / Horário</th>
                        <th className="p-2">Laboratório</th>
                        <th className="p-2">Professor</th>
                        <th className="p-2">Disciplina</th>
                        <th className="p-2">Turma</th>
                        <th className="p-2">Alunos</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {list.map((b) => {
                        const slot = slotMap.get(b.time_slot_id);
                        const st = getStatusStyle(b.status);
                        return (
                          <tr key={b.id} className="print-break-inside-avoid">
                            <td className="p-2 font-mono">{formatDateShortPT(b.data)}</td>
                            <td className="p-2">{SHIFT_LABELS[b.shift]?.label} ({slot?.rotulo})</td>
                            <td className="p-2 font-semibold">{b.lab_nome}</td>
                            <td className="p-2">{b.professor || '—'}</td>
                            <td className="p-2">{b.disciplina || '—'}</td>
                            <td className="p-2">{b.turma || '—'}</td>
                            <td className="p-2">{b.qtd_alunos || 0}</td>
                            <td className={`p-2 font-semibold ${st.textClass}`}>{st.label}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            });
          })()}
        </div>
      ) : (
        <div className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#003B6D] text-white font-bold">
              <tr>
                <th className="p-2.5">Data</th>
                <th className="p-2.5">Turno / Horário</th>
                <th className="p-2.5">Setor</th>
                <th className="p-2.5">Laboratório</th>
                <th className="p-2.5">Professor</th>
                <th className="p-2.5">Disciplina</th>
                <th className="p-2.5">Turma</th>
                <th className="p-2.5">Qtd Alunos</th>
                <th className="p-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-500">
                    Nenhuma aula encontrada para os filtros atuais.
                  </td>
                </tr>
              ) : (
                sorted.map((b) => {
                  const slot = slotMap.get(b.time_slot_id);
                  const sName = sectorMap.get(b.sector_id) || b.sector_id;
                  const st = getStatusStyle(b.status);
                  return (
                    <tr key={b.id} className="print-break-inside-avoid even:bg-slate-50">
                      <td className="p-2.5 font-mono">{formatDateShortPT(b.data)}</td>
                      <td className="p-2.5">{slot?.rotulo || b.time_slot_id}</td>
                      <td className="p-2.5">{sName}</td>
                      <td className="p-2.5 font-semibold text-slate-900">{b.lab_nome}</td>
                      <td className="p-2.5">{b.professor || '—'}</td>
                      <td className="p-2.5">{b.disciplina || '—'}</td>
                      <td className="p-2.5">{b.turma || '—'}</td>
                      <td className="p-2.5">{b.qtd_alunos || 0}</td>
                      <td className={`p-2.5 font-semibold ${st.textClass}`}>{st.label}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Rodapé do Relatório */}
      <div className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
        <div>UNINOVE — Sistema de Gestão de Laboratórios de Saúde (LabSaúde)</div>
        <div>Documento gerado eletronicamente para fins acadêmicos e operacionais.</div>
      </div>
    </div>
  );
}
