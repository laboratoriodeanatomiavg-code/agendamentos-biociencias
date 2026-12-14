import React from 'react';
import type { Booking, Lab, LabCategory, Sector, TimeSlot } from '../types';
import { formatDateLongPT, formatDateShortPT } from '../utils/dateUtils';
import { getStatusStyle, SHIFT_LABELS } from '../utils/colorPalette';

export interface PrintableReportProps {
  mode: 'periodo' | 'setor' | 'professor' | 'dia' | 'categoria';
  bookings: Booking[];
  sectors: Sector[];
  timeSlots: TimeSlot[];
  labs: Lab[];
  categories: LabCategory[];
  selectedSectorId: string;
  selectedDate: string;
  userName?: string;
  targetCategoryId?: string;
  categoryPeriodFilter?: 'semester' | 'month' | 'all';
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
  userName,
  targetCategoryId = 'all',
  categoryPeriodFilter = 'semester',
}: PrintableReportProps) {
  const sectorMap = new Map(sectors.map((s) => [s.id, s.nome]));
  const slotMap = new Map(timeSlots.map((t) => [t.id, t]));
  const sectorName =
    selectedSectorId === 'all'
      ? 'Todos os Setores / Geral'
      : sectorMap.get(selectedSectorId) || selectedSectorId;

  const nowFormatted = new Date().toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  // Filtra agendamentos ativos (não cancelados para o relatório operacional)
  const activeBookings = bookings.filter((b) => {
    if (b.status === 'cancelada') return false;
    if (mode === 'dia' && selectedDate) {
      return b.data === selectedDate;
    }
    return true;
  });

  const sorted = [...activeBookings].sort((a, b) => {
    if (a.data !== b.data) return a.data.localeCompare(b.data);
    const sa = slotMap.get(a.time_slot_id)?.ordem ?? 99;
    const sb = slotMap.get(b.time_slot_id)?.ordem ?? 99;
    if (sa !== sb) return sa - sb;
    return (a.lab_nome || '').localeCompare(b.lab_nome || '');
  });

  const periodLabel =
    mode === 'dia' && selectedDate
      ? formatDateLongPT(selectedDate)
      : mode === 'categoria'
      ? categoryPeriodFilter === 'month'
        ? `Mês Selecionado (${selectedDate ? selectedDate.slice(0, 7) : 'Atual'})`
        : categoryPeriodFilter === 'semester'
        ? `Semestre Vigente (${selectedDate ? formatDateShortPT(selectedDate) : 'Atual'})`
        : 'Todo o Período Cadastrado'
      : selectedDate
      ? `Semestre Vigente · Referência: ${formatDateShortPT(selectedDate)}`
      : 'Semestre Vigente';

  const modeTitle =
    mode === 'dia'
      ? 'Relatório de Agendamento — Diário'
      : mode === 'setor'
      ? 'Relatório de Agendamento — Por Setor'
      : mode === 'professor'
      ? 'Relatório de Agendamento — Por Professor'
      : mode === 'categoria'
      ? 'Relatório de Ocupação por Categoria de Laboratório'
      : 'Relatório de Agendamento';

  return (
    <div id="printable-report" className="print-only hidden bg-white text-slate-900 p-6 sm:p-8 font-sans">
      {/* Logotipo para Impressão */}
      <img
        src="/human-body-with-cells-blue-tones.jpg"
        alt="Laboratórios de Saúde"
        className="hidden print:block mx-auto h-16 mb-4 object-contain rounded-md"
      />

      {/* Cabeçalho Corporativo Institucional UNINOVE */}
      <div className="border-b-2 border-[#003B6D] pb-5 mb-5 flex items-start justify-between gap-6">
        <div className="flex items-start gap-3.5">
          {/* Logo / Monograma Institucional UNINOVE em SVG */}
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#003B6D] text-white shadow-xs">
            <svg width="32" height="32" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="36" height="36" rx="6" fill="#003B6D" />
              <path
                d="M8 8V28H13V18C13 15.2386 15.2386 13 18 13C20.7614 13 23 15.2386 23 18V28H28V8H23V14.5C21.8 13.5 20 12.8 18 12.8C16 12.8 14.2 13.5 13 14.5V8H8Z"
                fill="white"
              />
              <circle cx="28" cy="8" r="2.8" fill="#D9162A" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black tracking-wider text-[#003B6D] uppercase">
                UNINOVE
              </span>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                · Universidade Nove de Julho
              </span>
            </div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight leading-snug mt-0.5">
              {modeTitle}
            </h1>
            <p className="text-[11px] text-slate-600 font-medium">
              Diretoria de Ciências da Saúde · Gestão Acadêmica e Operacional de Laboratórios (LabSaúde)
            </p>
          </div>
        </div>

        {/* Metadados do Relatório */}
        <div className="text-right text-[11px] text-slate-600 space-y-1 bg-slate-50 p-2.5 rounded-lg border border-slate-200/90 min-w-[240px] shrink-0">
          <div>
            <strong className="text-slate-900 font-semibold">Período:</strong>{' '}
            <span className="text-slate-800">{periodLabel}</span>
          </div>
          <div>
            <strong className="text-slate-900 font-semibold">Setor:</strong>{' '}
            <span className="text-slate-800">{sectorName}</span>
          </div>
          <div>
            <strong className="text-slate-900 font-semibold">Emissão:</strong>{' '}
            <span className="font-mono text-slate-800">{nowFormatted}</span>
          </div>
          {userName && (
            <div>
              <strong className="text-slate-900 font-semibold">Emitido por:</strong>{' '}
              <span className="text-slate-800">{userName}</span>
            </div>
          )}
          <div>
            <strong className="text-slate-900 font-semibold">Total de Aulas:</strong>{' '}
            <span className="font-mono tabular-nums font-bold text-[#003B6D]">{sorted.length}</span>
          </div>
        </div>
      </div>

      {/* Conteúdo do Relatório de acordo com o modo selecionado */}
      {mode === 'professor' ? (
        <div className="space-y-5">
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
              return (
                <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-lg">
                  Nenhum registro encontrado para este relatório de professores.
                </div>
              );
            }

            return profEntries.map(([prof, list]) => (
              <div
                key={prof}
                className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden mb-4 bg-white"
              >
                <div className="bg-slate-100/80 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#003B6D]" />
                    <h3 className="text-xs font-bold text-slate-900">{prof}</h3>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600 font-mono tabular-nums">
                    {list.length} aula(s) · {list.length * 2}h estimadas
                  </span>
                </div>
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2 w-20">Data</th>
                      <th className="p-2 w-24">Horário</th>
                      <th className="p-2">Laboratório</th>
                      <th className="p-2">Disciplina / Conteúdo</th>
                      <th className="p-2 w-20">Turma</th>
                      <th className="p-2 w-24">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {list.map((b) => {
                      const slot = slotMap.get(b.time_slot_id);
                      const st = getStatusStyle(b.status);
                      return (
                        <tr key={b.id} className="print-break-inside-avoid even:bg-slate-50/40">
                          <td className="p-2 font-mono tabular-nums">{formatDateShortPT(b.data)}</td>
                          <td className="p-2 font-mono">{slot?.rotulo || b.time_slot_id}</td>
                          <td className="p-2 font-semibold text-slate-900">{b.lab_nome}</td>
                          <td className="p-2 text-slate-700">{b.disciplina || b.tema || '—'}</td>
                          <td className="p-2">{b.turma || '—'}</td>
                          <td className="p-2">
                            <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-medium border border-slate-200 bg-white text-slate-800">
                              {st.label}
                            </span>
                          </td>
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
        <div className="space-y-5">
          {(() => {
            const bySec = new Map<string, Booking[]>();
            for (const b of sorted) {
              const list = bySec.get(b.sector_id) || [];
              list.push(b);
              bySec.set(b.sector_id, list);
            }
            const secEntries = Array.from(bySec.entries());

            if (secEntries.length === 0) {
              return (
                <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-lg">
                  Nenhum registro encontrado para este relatório de setores.
                </div>
              );
            }

            return secEntries.map(([secId, list]) => {
              const sName = sectorMap.get(secId) || secId;
              return (
                <div
                  key={secId}
                  className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden mb-4 bg-white"
                >
                  <div className="bg-slate-100/80 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#003B6D]" />
                      <h3 className="text-xs font-bold text-slate-900">Setor: {sName}</h3>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600 font-mono tabular-nums">
                      {list.length} aula(s) agendada(s)
                    </span>
                  </div>
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="p-2 w-20">Data</th>
                        <th className="p-2 w-28">Turno / Horário</th>
                        <th className="p-2">Laboratório</th>
                        <th className="p-2">Professor</th>
                        <th className="p-2">Disciplina / Conteúdo</th>
                        <th className="p-2 w-20">Turma</th>
                        <th className="p-2 w-14 text-center">Alunos</th>
                        <th className="p-2 w-24">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {list.map((b) => {
                        const slot = slotMap.get(b.time_slot_id);
                        const st = getStatusStyle(b.status);
                        const shiftLabel = SHIFT_LABELS[b.shift]?.label || b.shift;
                        return (
                          <tr key={b.id} className="print-break-inside-avoid even:bg-slate-50/40">
                            <td className="p-2 font-mono tabular-nums">{formatDateShortPT(b.data)}</td>
                            <td className="p-2">
                              {shiftLabel} <span className="text-slate-500 font-mono">({slot?.rotulo || b.time_slot_id})</span>
                            </td>
                            <td className="p-2 font-semibold text-slate-900">{b.lab_nome}</td>
                            <td className="p-2">{b.professor || '—'}</td>
                            <td className="p-2 text-slate-700">{b.disciplina || b.tema || '—'}</td>
                            <td className="p-2">{b.turma || '—'}</td>
                            <td className="p-2 text-center font-mono tabular-nums">{b.qtd_alunos || 0}</td>
                            <td className="p-2">
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-medium border border-slate-200 bg-white text-slate-800">
                                {st.label}
                              </span>
                            </td>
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
      ) : mode === 'categoria' ? (
        /* Modo Ocupação por Categoria de Laboratório */
        <div className="space-y-6">
          {(() => {
            const countMap = new Map<string, number>();
            const categoryDirectCountMap = new Map<string, number>();

            for (const b of sorted) {
              let matchedLabId = b.lab_id;
              if (!matchedLabId && b.lab_nome) {
                const match = labs.find((l) => l.nome.toLowerCase() === b.lab_nome.toLowerCase());
                if (match) matchedLabId = match.id;
              }
              if (matchedLabId) {
                countMap.set(matchedLabId, (countMap.get(matchedLabId) || 0) + 1);
              } else if (b.categoria) {
                const catMatch = categories.find(
                  (c) => c.id === b.categoria || c.nome.toLowerCase() === b.categoria.toLowerCase()
                );
                if (catMatch) {
                  categoryDirectCountMap.set(catMatch.id, (categoryDirectCountMap.get(catMatch.id) || 0) + 1);
                }
              }
            }

            const relevantCategories = categories.filter((cat) => {
              if (selectedSectorId !== 'all' && cat.sector_id !== selectedSectorId) return false;
              if (targetCategoryId !== 'all' && cat.id !== targetCategoryId) return false;
              return true;
            });

            const categoryStatsList = relevantCategories.map((cat) => {
              const sec = sectors.find((s) => s.id === cat.sector_id);
              const catLabs = labs.filter((l) => l.category_id === cat.id);
              const labsBreakdown = catLabs
                .map((lab) => ({ lab, count: countMap.get(lab.id) || 0 }))
                .sort((a, b) => b.count - a.count || a.lab.nome.localeCompare(b.lab.nome, 'pt-BR'));
              const directCount = categoryDirectCountMap.get(cat.id) || 0;
              const total = labsBreakdown.reduce((acc, curr) => acc + curr.count, 0) + directCount;
              return { category: cat, sector: sec, labs: labsBreakdown, total };
            });

            categoryStatsList.sort((a, b) => b.total - a.total || (a.category.ordem || 0) - (b.category.ordem || 0));

            const grandTotalAulas = categoryStatsList.reduce((acc, curr) => acc + curr.total, 0);
            const totalLabsCount = categoryStatsList.reduce((acc, curr) => acc + curr.labs.length, 0);

            return (
              <>
                {/* Indicadores KPI */}
                <div className="grid grid-cols-4 gap-3 print-break-inside-avoid">
                  <div className="p-3 bg-sky-50 rounded-lg border border-sky-200">
                    <div className="text-[10px] font-bold text-sky-800 uppercase">Total de Aulas</div>
                    <div className="text-lg font-black text-sky-950 mt-0.5">{grandTotalAulas}</div>
                    <div className="text-[9px] text-sky-700">no período de apuração</div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="text-[10px] font-bold text-slate-700 uppercase">Carga Horária</div>
                    <div className="text-lg font-black text-slate-900 mt-0.5">{grandTotalAulas * 2}h</div>
                    <div className="text-[9px] text-slate-500">horas práticas estimadas</div>
                  </div>
                  <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                    <div className="text-[10px] font-bold text-emerald-800 uppercase">Laboratórios</div>
                    <div className="text-lg font-black text-emerald-950 mt-0.5">{totalLabsCount}</div>
                    <div className="text-[9px] text-emerald-700">em {categoryStatsList.length} categorias</div>
                  </div>
                  <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
                    <div className="text-[10px] font-bold text-amber-800 uppercase">Categoria Líder</div>
                    <div className="text-sm font-black text-amber-950 truncate mt-0.5">
                      {categoryStatsList[0]?.category.nome || '—'}
                    </div>
                    <div className="text-[9px] text-amber-700">
                      {categoryStatsList[0] ? `${categoryStatsList[0].total} aulas` : 'Sem registros'}
                    </div>
                  </div>
                </div>

                {/* Tabela Sintética Consolidada */}
                <div className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden bg-white">
                  <div className="bg-[#003B6D] text-white px-4 py-2 font-bold text-xs">
                    Quadro Consolidado de Ocupação por Categoria de Laboratório
                  </div>
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                      <tr>
                        <th className="p-2 w-8 text-center">#</th>
                        <th className="p-2">Categoria de Laboratório</th>
                        <th className="p-2">Setor</th>
                        <th className="p-2 w-14 text-center">Salas</th>
                        <th className="p-2 w-20 text-center">Total Aulas</th>
                        <th className="p-2 w-20 text-center">Horas Est.</th>
                        <th className="p-2 w-20 text-center">% Ocupação</th>
                        <th className="p-2 w-20 text-center">Média/Lab</th>
                        <th className="p-2">Salas Integrantes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {categoryStatsList.map((item, idx) => {
                        const secName = item.sector?.nome || 'Setor Geral';
                        const percent = grandTotalAulas > 0 ? ((item.total / grandTotalAulas) * 100).toFixed(1) : '0.0';
                        const avgPerLab = item.labs.length > 0 ? (item.total / item.labs.length).toFixed(1) : item.total.toFixed(1);
                        const labsNames = item.labs.map((l) => l.lab.nome).join(', ');
                        return (
                          <tr key={item.category.id} className="even:bg-slate-50/50">
                            <td className="p-2 text-center font-mono text-slate-500">{idx + 1}</td>
                            <td className="p-2 font-bold text-slate-900">{item.category.nome}</td>
                            <td className="p-2 text-slate-600">{secName}</td>
                            <td className="p-2 text-center font-mono">{item.labs.length}</td>
                            <td className="p-2 text-center font-bold text-[#003B6D] font-mono">{item.total}</td>
                            <td className="p-2 text-center font-mono text-slate-700">{item.total * 2}h</td>
                            <td className="p-2 text-center font-bold text-slate-800">{percent}%</td>
                            <td className="p-2 text-center font-mono">{avgPerLab}</td>
                            <td className="p-2 text-slate-600 text-[10px]">{labsNames || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                      <tr>
                        <td className="p-2 text-center"></td>
                        <td className="p-2">TOTAL GERAL</td>
                        <td className="p-2">—</td>
                        <td className="p-2 text-center font-mono">{totalLabsCount}</td>
                        <td className="p-2 text-center font-mono text-[#003B6D]">{grandTotalAulas}</td>
                        <td className="p-2 text-center font-mono">{grandTotalAulas * 2}h</td>
                        <td className="p-2 text-center">100.0%</td>
                        <td className="p-2 text-center font-mono">
                          {totalLabsCount > 0 ? (grandTotalAulas / totalLabsCount).toFixed(1) : '0.0'}
                        </td>
                        <td className="p-2 text-[10px] text-slate-500">{categoryStatsList.length} categorias</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Detalhes de Cada Categoria */}
                <div className="space-y-4 pt-2">
                  {categoryStatsList.map((item) => (
                    <div
                      key={`det-${item.category.id}`}
                      className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden bg-white"
                    >
                      <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-[#003B6D]" />
                          <h4 className="text-xs font-bold text-slate-900">
                            {item.category.nome} · <span className="text-slate-600 font-normal">{item.sector?.nome || 'Setor Geral'}</span>
                          </h4>
                        </div>
                        <span className="text-[11px] font-bold text-[#003B6D] font-mono">
                          {item.total} aulas · {item.total * 2}h
                        </span>
                      </div>
                      <table className="w-full text-[11px] text-left">
                        <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                          <tr>
                            <th className="p-2">Laboratório / Sala</th>
                            <th className="p-2 w-28">Andar</th>
                            <th className="p-2 w-20 text-center">Capacidade</th>
                            <th className="p-2 w-24 text-center">Aulas</th>
                            <th className="p-2 w-24 text-center">Carga Horária</th>
                            <th className="p-2 w-28 text-center">% na Categoria</th>
                            <th className="p-2">Observações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {item.labs.map(({ lab, count }) => {
                            const share = item.total > 0 ? ((count / item.total) * 100).toFixed(1) : '0.0';
                            return (
                              <tr key={lab.id} className="even:bg-slate-50/50">
                                <td className="p-2 font-bold text-slate-900">{lab.nome}</td>
                                <td className="p-2 text-slate-600">{lab.andar || '—'}</td>
                                <td className="p-2 text-center font-mono">{lab.capacidade || 30}</td>
                                <td className="p-2 text-center font-bold font-mono text-slate-900">{count}</td>
                                <td className="p-2 text-center font-mono text-slate-700">{count * 2}h</td>
                                <td className="p-2 text-center font-semibold text-[#003B6D]">{share}%</td>
                                <td className="p-2 text-slate-500 text-[10px]">{lab.observacoes || 'Laboratório ativo'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </>
            );
          })()}
        </div>
      ) : (
        /* Modo Período / Diário (Tabela Geral de Agendamentos) */
        <div className="print-break-inside-avoid border border-slate-200 rounded-lg overflow-hidden bg-white">
          <table className="w-full text-[11px] text-left">
            <thead className="bg-slate-100 text-slate-800 font-bold border-b-2 border-slate-300">
              <tr>
                <th className="p-2.5 w-20">Data</th>
                <th className="p-2.5 w-28">Turno / Horário</th>
                <th className="p-2.5">Setor</th>
                <th className="p-2.5">Laboratório</th>
                <th className="p-2.5">Professor</th>
                <th className="p-2.5">Disciplina / Tema</th>
                <th className="p-2.5 w-20">Turma</th>
                <th className="p-2.5 w-14 text-center">Alunos</th>
                <th className="p-2.5 w-24">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-xs text-slate-500">
                    Nenhuma aula encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                sorted.map((b) => {
                  const slot = slotMap.get(b.time_slot_id);
                  const sName = sectorMap.get(b.sector_id) || b.sector_id;
                  const st = getStatusStyle(b.status);
                  const shiftLabel = SHIFT_LABELS[b.shift]?.label || b.shift;
                  return (
                    <tr key={b.id} className="print-break-inside-avoid even:bg-slate-50/50">
                      <td className="p-2.5 font-mono tabular-nums">{formatDateShortPT(b.data)}</td>
                      <td className="p-2.5">
                        <span className="font-semibold text-slate-700">{shiftLabel}</span>{' '}
                        <span className="text-slate-500 font-mono text-[10px]">({slot?.rotulo || b.time_slot_id})</span>
                      </td>
                      <td className="p-2.5 text-slate-700">{sName}</td>
                      <td className="p-2.5 font-bold text-slate-900">{b.lab_nome}</td>
                      <td className="p-2.5 text-slate-800 font-medium">{b.professor || '—'}</td>
                      <td className="p-2.5 text-slate-700">{b.disciplina || b.tema || '—'}</td>
                      <td className="p-2.5">{b.turma || '—'}</td>
                      <td className="p-2.5 text-center font-mono tabular-nums">{b.qtd_alunos || 0}</td>
                      <td className="p-2.5">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border border-slate-200 bg-white text-slate-800">
                          {st.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Rodapé Corporativo com Paginação e Identificação Institucional */}
      <div className="print-report-footer print-only hidden pt-3 mt-6 border-t border-slate-300 text-[10px] text-slate-500 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="font-black text-[#003B6D]">UNINOVE</span>
          <span>— Universidade Nove de Julho · Sistema de Gestão de Laboratórios de Saúde (LabSaúde)</span>
        </div>
        <div className="text-center text-slate-400">
          Documento emitido eletronicamente para controle acadêmico e sanitário · Dados sujeitos a atualização
        </div>
        <div className="font-mono font-semibold text-slate-700">
          Página 1 de 1
        </div>
      </div>
    </div>
  );
}
