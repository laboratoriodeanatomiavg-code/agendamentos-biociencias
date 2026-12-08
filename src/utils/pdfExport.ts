import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Booking, Lab, LabCategory, Sector, TimeSlot } from '../types';
import { formatDateLongPT, formatDateShortPT } from './dateUtils';
import { getStatusStyle, SHIFT_LABELS } from './colorPalette';

export interface PDFExportOptions {
  mode: 'periodo' | 'setor' | 'professor' | 'dia';
  bookings: Booking[];
  sectors: Sector[];
  timeSlots: TimeSlot[];
  selectedSectorId: string;
  selectedDate: string;
  userName?: string;
}

export function exportBookingsToPDF({
  mode,
  bookings,
  sectors,
  timeSlots,
  selectedSectorId,
  selectedDate,
  userName,
}: PDFExportOptions): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const sectorMap = new Map(sectors.map((s) => [s.id, s.nome]));
  const slotMap = new Map(timeSlots.map((t) => [t.id, t]));
  const sectorName =
    selectedSectorId === 'all'
      ? 'Todos os Setores / Geral'
      : sectorMap.get(selectedSectorId) || selectedSectorId;

  const now = new Date();
  const nowFormatted = now.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  // Filtra agendamentos ativos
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
      : selectedDate
      ? `Semestre Vigente (Ref: ${formatDateShortPT(selectedDate)})`
      : 'Semestre Vigente';

  const modeTitle =
    mode === 'dia'
      ? 'Relatório de Agendamento — Diário'
      : mode === 'setor'
      ? 'Relatório de Agendamento — Por Setor'
      : mode === 'professor'
      ? 'Relatório de Agendamento — Por Professor'
      : 'Relatório de Agendamento — Geral';

  const drawHeader = (startY = 10) => {
    // Logo / Emblema UNINOVE
    doc.setFillColor(0, 59, 109); // #003B6D
    doc.roundedRect(14, startY, 13, 13, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('U9', 17.5, startY + 8.5);

    // Ponto vermelho institucional UNINOVE
    doc.setFillColor(217, 22, 42); // #D9162A
    doc.circle(26.5, startY + 2.5, 1.4, 'F');

    // Títulos Institucionais
    doc.setTextColor(0, 59, 109);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('UNINOVE', 30, startY + 4.5);

    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('· Universidade Nove de Julho', 49, startY + 4.5);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(modeTitle, 30, startY + 10);

    doc.setTextColor(71, 85, 105);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(
      'Diretoria de Ciências da Saúde · Gestão Operacional de Laboratórios (LabSaúde)',
      30,
      startY + 14
    );

    // Bloco de metadados à direita
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(200, startY, 83, 16, 1.5, 1.5, 'FD');

    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text('Período:', 203, startY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(periodLabel.slice(0, 36), 218, startY + 4);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Setor:', 203, startY + 8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(sectorName.slice(0, 30), 214, startY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Emissão:', 203, startY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`${nowFormatted} · Total: ${sorted.length} aulas`, 218, startY + 12);

    // Linha divisória institucional
    doc.setDrawColor(0, 59, 109);
    doc.setLineWidth(0.5);
    doc.line(14, startY + 18, 283, startY + 18);
  };

  // Desenha o cabeçalho na primeira página
  drawHeader(10);

  if (mode === 'professor') {
    // Agrupa por professor
    const byProf = new Map<string, Booking[]>();
    for (const b of sorted) {
      const prof = (b.professor || 'Sem professor informado').trim();
      const list = byProf.get(prof) || [];
      list.push(b);
      byProf.set(prof, list);
    }
    const profEntries = Array.from(byProf.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    let currentY = 32;

    if (profEntries.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text('Nenhum agendamento encontrado para o filtro selecionado.', 14, currentY + 10);
    } else {
      for (const [prof, list] of profEntries) {
        // Se estiver muito próximo do fim da página, cria nova página
        if (currentY > 175) {
          doc.addPage();
          drawHeader(10);
          currentY = 32;
        }

        // Barra de título do professor
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(14, currentY, 269, 7, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 59, 109);
        doc.text(`Docente: ${prof}`, 18, currentY + 4.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`${list.length} aula(s) · ${list.length * 2}h estimadas`, 245, currentY + 4.8);

        currentY += 8;

        const bodyData = list.map((b) => {
          const slot = slotMap.get(b.time_slot_id);
          const st = getStatusStyle(b.status);
          return [
            formatDateShortPT(b.data),
            slot?.rotulo || b.time_slot_id,
            b.lab_nome || '—',
            b.disciplina || b.tema || '—',
            b.turma || '—',
            b.qtd_alunos || 0,
            st.label,
          ];
        });

        autoTable(doc, {
          startY: currentY,
          head: [['Data', 'Horário', 'Laboratório', 'Disciplina / Conteúdo', 'Turma', 'Alunos', 'Status']],
          body: bodyData,
          theme: 'striped',
          headStyles: {
            fillColor: [0, 59, 109],
            textColor: [255, 255, 255],
            fontSize: 7.5,
            fontStyle: 'bold',
            cellPadding: 2,
          },
          bodyStyles: {
            fontSize: 7.5,
            cellPadding: 2,
            textColor: [15, 23, 42],
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          margin: { left: 14, right: 14, bottom: 16 },
        });

        const finalY = (doc as any).lastAutoTable?.finalY;
        currentY = (finalY || currentY) + 6;
      }
    }
  } else if (mode === 'setor') {
    // Agrupa por setor
    const bySec = new Map<string, Booking[]>();
    for (const b of sorted) {
      const list = bySec.get(b.sector_id) || [];
      list.push(b);
      bySec.set(b.sector_id, list);
    }
    const secEntries = Array.from(bySec.entries());

    let currentY = 32;

    if (secEntries.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text('Nenhum agendamento encontrado para o filtro selecionado.', 14, currentY + 10);
    } else {
      for (const [secId, list] of secEntries) {
        if (currentY > 175) {
          doc.addPage();
          drawHeader(10);
          currentY = 32;
        }

        const sName = sectorMap.get(secId) || secId;
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(14, currentY, 269, 7, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 59, 109);
        doc.text(`Setor: ${sName}`, 18, currentY + 4.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`${list.length} aula(s) agendada(s)`, 245, currentY + 4.8);

        currentY += 8;

        const bodyData = list.map((b) => {
          const slot = slotMap.get(b.time_slot_id);
          const st = getStatusStyle(b.status);
          const shiftLabel = SHIFT_LABELS[b.shift]?.label || b.shift;
          return [
            formatDateShortPT(b.data),
            `${shiftLabel} (${slot?.rotulo || b.time_slot_id})`,
            b.lab_nome || '—',
            b.professor || '—',
            b.disciplina || b.tema || '—',
            b.turma || '—',
            b.qtd_alunos || 0,
            st.label,
          ];
        });

        autoTable(doc, {
          startY: currentY,
          head: [['Data', 'Turno / Horário', 'Laboratório', 'Professor', 'Disciplina / Conteúdo', 'Turma', 'Alunos', 'Status']],
          body: bodyData,
          theme: 'striped',
          headStyles: {
            fillColor: [0, 59, 109],
            textColor: [255, 255, 255],
            fontSize: 7.5,
            fontStyle: 'bold',
            cellPadding: 2,
          },
          bodyStyles: {
            fontSize: 7.5,
            cellPadding: 2,
            textColor: [15, 23, 42],
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          margin: { left: 14, right: 14, bottom: 16 },
        });

        const finalY = (doc as any).lastAutoTable?.finalY;
        currentY = (finalY || currentY) + 6;
      }
    }
  } else {
    // Tabela completa do Período ou do Dia selecionado
    const bodyData = sorted.map((b) => {
      const slot = slotMap.get(b.time_slot_id);
      const sName = sectorMap.get(b.sector_id) || b.sector_id;
      const st = getStatusStyle(b.status);
      const shiftLabel = SHIFT_LABELS[b.shift]?.label || b.shift;
      return [
        formatDateShortPT(b.data),
        `${shiftLabel} (${slot?.rotulo || b.time_slot_id})`,
        sName,
        b.lab_nome || '—',
        b.professor || '—',
        b.disciplina || b.tema || '—',
        b.turma || '—',
        b.qtd_alunos || 0,
        st.label,
      ];
    });

    autoTable(doc, {
      startY: 32,
      head: [
        [
          'Data',
          'Turno / Horário',
          'Setor',
          'Laboratório',
          'Professor',
          'Disciplina / Tema',
          'Turma',
          'Alunos',
          'Status',
        ],
      ],
      body: bodyData,
      theme: 'striped',
      headStyles: {
        fillColor: [0, 59, 109],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 2.5,
      },
      bodyStyles: {
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [15, 23, 42],
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 20 }, // Data
        1: { cellWidth: 32 }, // Turno/Horário
        2: { cellWidth: 30 }, // Setor
        3: { cellWidth: 35, fontStyle: 'bold' }, // Laboratório
        4: { cellWidth: 35 }, // Professor
        5: { cellWidth: 47 }, // Disciplina
        6: { cellWidth: 26 }, // Turma
        7: { cellWidth: 16, halign: 'center' }, // Alunos
        8: { cellWidth: 28 }, // Status
      },
      margin: { left: 14, right: 14, bottom: 16 },
    });
  }

  // Rodapé Corporativo e Numeração de Páginas em todas as páginas
  const totalPages = (doc.internal as any).getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Linha do rodapé
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);

    // Texto institucional
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.text(
      'UNINOVE — Universidade Nove de Julho · Sistema de Gestão de Laboratórios de Saúde (LabSaúde) · Documento Oficial',
      14,
      pageHeight - 6.5
    );

    // Paginação
    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
  }

  // Salva diretamente o arquivo PDF com download imediato no navegador
  const stamp = selectedDate || now.toISOString().slice(0, 10);
  const sanitizedMode = mode === 'dia' ? 'diario' : mode;
  doc.save(`relatorio_agendamento_${sanitizedMode}_${stamp}.pdf`);
}

export interface CategoryOccupancyPDFOptions {
  periodFilter: 'semester' | 'month' | 'all';
  selectedDate?: string;
  selectedSectorId?: string;
  targetCategoryId?: string;
  reportDetailLevel?: 'summary' | 'detailed';
  categories: LabCategory[];
  sectors: Sector[];
  labs: Lab[];
  bookings: Booking[];
  timeSlots: TimeSlot[];
  userName?: string;
}

export function exportCategoryOccupancyPDF({
  periodFilter,
  selectedDate,
  selectedSectorId = 'all',
  targetCategoryId = 'all',
  reportDetailLevel = 'summary',
  categories,
  sectors,
  labs,
  bookings,
  timeSlots,
  userName,
}: CategoryOccupancyPDFOptions): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const sectorMap = new Map(sectors.map((s) => [s.id, s.nome]));
  const slotMap = new Map(timeSlots.map((t) => [t.id, t]));
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-11
  const isS1 = currentMonth <= 5;

  const nowFormatted = now.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  // Filtra agendamentos ativos e pelo período
  const filteredBookings = bookings.filter((b) => {
    if (b.status === 'cancelada') return false;
    if (!b.data) return false;

    // Filtro de setor
    if (selectedSectorId !== 'all' && b.sector_id !== selectedSectorId) {
      return false;
    }

    if (periodFilter === 'month') {
      const targetYM = selectedDate
        ? selectedDate.slice(0, 7)
        : `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
      return b.data.startsWith(targetYM);
    } else if (periodFilter === 'semester') {
      const [yStr, mStr] = b.data.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mStr, 10) - 1;
      const refYear = selectedDate ? parseInt(selectedDate.split('-')[0], 10) : currentYear;
      if (y !== refYear) return false;
      const bIsS1 = m <= 5;
      const refIsS1 = selectedDate ? parseInt(selectedDate.split('-')[1], 10) - 1 <= 5 : isS1;
      return bIsS1 === refIsS1;
    }
    return true; // 'all'
  });

  // Rótulo textual do período
  let periodLabel = 'Todo o Período';
  if (periodFilter === 'month') {
    const refDate = selectedDate || now.toISOString().slice(0, 10);
    const [y, m] = refDate.split('-');
    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    periodLabel = `${monthNames[parseInt(m, 10) - 1]} / ${y}`;
  } else if (periodFilter === 'semester') {
    const refDate = selectedDate || now.toISOString().slice(0, 10);
    const [y, m] = refDate.split('-');
    const sem = parseInt(m, 10) <= 6 ? '1º Semestre' : '2º Semestre';
    periodLabel = `${sem} de ${y}`;
  }

  // Contagem por laboratório e direta por categoria
  const countMap = new Map<string, number>();
  const categoryDirectCountMap = new Map<string, number>();

  for (const b of filteredBookings) {
    let matchedLabId = b.lab_id;
    if (!matchedLabId && b.lab_nome) {
      const match = labs.find((l) => l.nome.toLowerCase() === b.lab_nome.toLowerCase());
      if (match) {
        matchedLabId = match.id;
      }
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

  // Setores no escopo
  const relevantCategories = categories.filter((cat) => {
    if (selectedSectorId !== 'all' && cat.sector_id !== selectedSectorId) {
      return false;
    }
    if (targetCategoryId !== 'all' && cat.id !== targetCategoryId) {
      return false;
    }
    return true;
  });

  // Monta estatísticas de cada categoria
  const categoryStatsList = relevantCategories.map((cat) => {
    const sec = sectors.find((s) => s.id === cat.sector_id);
    const catLabs = labs.filter((l) => l.category_id === cat.id);

    const labsBreakdown = catLabs
      .map((lab) => ({
        lab,
        count: countMap.get(lab.id) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.lab.nome.localeCompare(b.lab.nome, 'pt-BR'));

    const directCount = categoryDirectCountMap.get(cat.id) || 0;
    const labsSum = labsBreakdown.reduce((acc, curr) => acc + curr.count, 0);
    const total = labsSum + directCount;

    // Aulas atribuídas a esta categoria
    const catBookings = filteredBookings.filter((b) => {
      if (b.categoria === cat.id || b.categoria?.toLowerCase() === cat.nome.toLowerCase()) {
        return true;
      }
      return catLabs.some(
        (l) => l.id === b.lab_id || (b.lab_nome && l.nome.toLowerCase() === b.lab_nome.toLowerCase())
      );
    });

    return {
      category: cat,
      sector: sec,
      labs: labsBreakdown,
      total,
      bookings: catBookings,
    };
  });

  // Se 'all', verifica laboratórios não categorizados
  if (targetCategoryId === 'all') {
    const knownCatIds = new Set(categories.map((c) => c.id));
    const uncategorizedLabs = labs.filter((l) => {
      if (selectedSectorId !== 'all') {
        const labSector = sectors.find((s) => s.id === selectedSectorId);
        if (labSector && l.category_id) return false;
      }
      return !l.category_id || !knownCatIds.has(l.category_id);
    });

    if (uncategorizedLabs.length > 0) {
      const labsBreakdown = uncategorizedLabs
        .map((lab) => ({
          lab,
          count: countMap.get(lab.id) || 0,
        }))
        .sort((a, b) => b.count - a.count || a.lab.nome.localeCompare(b.lab.nome, 'pt-BR'));

      const total = labsBreakdown.reduce((acc, curr) => acc + curr.count, 0);

      const uncatBookings = filteredBookings.filter((b) =>
        uncategorizedLabs.some(
          (l) => l.id === b.lab_id || (b.lab_nome && l.nome.toLowerCase() === b.lab_nome.toLowerCase())
        )
      );

      if (total > 0 || uncategorizedLabs.length > 0) {
        categoryStatsList.push({
          category: {
            id: 'uncategorized',
            sector_id: '',
            nome: 'Outros / Não Categorizados',
            cor: 'slate',
            ordem: 9999,
          },
          sector: undefined,
          labs: labsBreakdown,
          total,
          bookings: uncatBookings,
        });
      }
    }
  }

  // Ordena por total de aulas decrescente
  categoryStatsList.sort((a, b) => {
    if (b.total !== a.total) {
      return b.total - a.total;
    }
    return (a.category.ordem || 0) - (b.category.ordem || 0);
  });

  // Totais consolidados
  const grandTotalAulas = categoryStatsList.reduce((acc, curr) => acc + curr.total, 0);
  const grandTotalHours = grandTotalAulas * 2;
  const totalLabsInScope = categoryStatsList.reduce((acc, curr) => acc + curr.labs.length, 0);
  const topCategory = categoryStatsList.length > 0 && categoryStatsList[0].total > 0 ? categoryStatsList[0] : null;

  const sectorName =
    selectedSectorId === 'all'
      ? 'Todos os Setores / Geral'
      : sectorMap.get(selectedSectorId) || selectedSectorId;

  const targetCategoryObj =
    targetCategoryId !== 'all' ? categories.find((c) => c.id === targetCategoryId) : null;

  const modeTitle = targetCategoryObj
    ? `Relatório de Ocupação — Categoria: ${targetCategoryObj.nome}`
    : 'Relatório de Ocupação por Categoria de Laboratório';

  const drawHeader = (startY = 10) => {
    // Logo / Emblema UNINOVE
    doc.setFillColor(0, 59, 109); // #003B6D
    doc.roundedRect(14, startY, 13, 13, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('U9', 17.5, startY + 8.5);

    // Ponto vermelho institucional UNINOVE
    doc.setFillColor(217, 22, 42); // #D9162A
    doc.circle(26.5, startY + 2.5, 1.4, 'F');

    // Títulos Institucionais
    doc.setTextColor(0, 59, 109);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('UNINOVE', 30, startY + 4.5);

    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('· Universidade Nove de Julho', 49, startY + 4.5);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(modeTitle, 30, startY + 10);

    doc.setTextColor(71, 85, 105);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(
      'Diretoria de Ciências da Saúde · Gestão Operacional de Laboratórios (LabSaúde) · Ocupação e Capacidade',
      30,
      startY + 14
    );

    // Bloco de metadados à direita
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(200, startY, 83, 16, 1.5, 1.5, 'FD');

    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text('Período:', 203, startY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(periodLabel.slice(0, 36), 218, startY + 4);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Setor:', 203, startY + 8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(sectorName.slice(0, 30), 214, startY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Emissão:', 203, startY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${nowFormatted}${userName ? ` · ${userName}` : ''}`,
      218,
      startY + 12
    );

    // Linha divisória institucional
    doc.setDrawColor(0, 59, 109);
    doc.setLineWidth(0.5);
    doc.line(14, startY + 18, 283, startY + 18);
  };

  // Desenha cabeçalho inicial
  drawHeader(10);

  // Cartões KPI de Resumo Executivo (x: 14 a 283 = 269mm)
  const cardY = 31;
  const cardW = 64.25;
  const cardH = 14;
  const gap = 4;

  // KPI 1: Total de Aulas
  doc.setFillColor(240, 249, 255); // sky-50
  doc.setDrawColor(186, 230, 253); // sky-200
  doc.roundedRect(14, cardY, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(3, 105, 161);
  doc.text('TOTAL DE AULAS NO PERÍODO', 17, cardY + 4.5);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(12, 74, 110);
  doc.text(`${grandTotalAulas} aulas`, 17, cardY + 11);

  // KPI 2: Carga Horária Estimada
  const kpi2X = 14 + cardW + gap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(kpi2X, cardY, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CARGA HORÁRIA PRÁTICA', kpi2X + 3, cardY + 4.5);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${grandTotalHours}h estimadas`, kpi2X + 3, cardY + 11);

  // KPI 3: Laboratórios Ativos / Cobertos
  const kpi3X = kpi2X + cardW + gap;
  doc.setFillColor(240, 253, 244); // emerald-50
  doc.setDrawColor(187, 247, 208); // emerald-200
  doc.roundedRect(kpi3X, cardY, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(21, 128, 61);
  doc.text('LABORATÓRIOS VINCULADOS', kpi3X + 3, cardY + 4.5);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(6, 78, 59);
  doc.text(`${totalLabsInScope} salas em ${categoryStatsList.length} categ.`, kpi3X + 3, cardY + 11);

  // KPI 4: Categoria Mais Demandada
  const kpi4X = kpi3X + cardW + gap;
  doc.setFillColor(254, 243, 199); // amber-50
  doc.setDrawColor(253, 230, 138); // amber-200
  doc.roundedRect(kpi4X, cardY, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(180, 83, 9);
  doc.text('CATEGORIA LÍDER EM DEMANDA', kpi4X + 3, cardY + 4.5);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(120, 53, 15);
  const topCatName = topCategory ? topCategory.category.nome : 'Nenhuma';
  doc.text(
    topCatName.length > 22 ? `${topCatName.slice(0, 20)}...` : topCatName,
    kpi4X + 3,
    cardY + 9.5
  );
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text(
    topCategory
      ? `${topCategory.total} aulas (${grandTotalAulas > 0 ? Math.round((topCategory.total / grandTotalAulas) * 100) : 0}%)`
      : 'Sem registros no período',
    kpi4X + 3,
    cardY + 12.8
  );

  let currentY = 48;

  // TABELA 1: Quadro Geral Consolidado de Ocupação por Categoria
  const summaryBody = categoryStatsList.map((item, idx) => {
    const secName = item.sector?.nome || 'Setor Geral';
    const percent = grandTotalAulas > 0 ? ((item.total / grandTotalAulas) * 100).toFixed(1) : '0.0';
    const avgPerLab =
      item.labs.length > 0 ? (item.total / item.labs.length).toFixed(1) : item.total.toFixed(1);
    const labsNames = item.labs.map((l) => l.lab.nome).join(', ');
    const displayLabs = labsNames.length > 55 ? `${labsNames.slice(0, 52)}...` : labsNames || '—';

    return [
      String(idx + 1),
      item.category.nome,
      secName,
      String(item.labs.length),
      String(item.total),
      `${item.total * 2}h`,
      `${percent}%`,
      avgPerLab,
      displayLabs,
    ];
  });

  // Linha de total geral na tabela sintética
  const summaryFoot = [
    [
      '',
      'TOTAL GERAL',
      '—',
      String(totalLabsInScope),
      String(grandTotalAulas),
      `${grandTotalHours}h`,
      '100.0%',
      (totalLabsInScope > 0 ? (grandTotalAulas / totalLabsInScope).toFixed(1) : '0.0'),
      `${categoryStatsList.length} categorias analisadas`,
    ],
  ];

  autoTable(doc, {
    startY: currentY,
    head: [
      [
        '#',
        'Categoria de Laboratório',
        'Setor',
        'Labs',
        'Total Aulas',
        'Carga Horária',
        '% Demanda',
        'Média/Lab',
        'Salas Integrantes',
      ],
    ],
    body: summaryBody,
    foot: summaryFoot,
    theme: 'striped',
    headStyles: {
      fillColor: [0, 59, 109],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.2,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [0, 59, 109],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.2,
    },
    bodyStyles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' }, // #
      1: { cellWidth: 50, fontStyle: 'bold' }, // Categoria
      2: { cellWidth: 32 }, // Setor
      3: { cellWidth: 12, halign: 'center' }, // Labs
      4: { cellWidth: 20, halign: 'center', fontStyle: 'bold' }, // Aulas
      5: { cellWidth: 22, halign: 'center' }, // Carga Horária
      6: { cellWidth: 22, halign: 'center' }, // % Demanda
      7: { cellWidth: 18, halign: 'center' }, // Média
      8: { cellWidth: 85 }, // Salas
    },
    margin: { left: 14, right: 14, bottom: 16 },
  });

  currentY = ((doc as any).lastAutoTable?.finalY || currentY) + 8;

  // SEÇÕES POR CATEGORIA COM DETALHE DE SALAS E (OPCIONALMENTE) LISTA DE AULAS
  for (const item of categoryStatsList) {
    // Se não couber o cabeçalho da categoria + tabela de salas (estimado 45mm), cria nova página
    if (currentY > 155) {
      doc.addPage();
      drawHeader(10);
      currentY = 32;
    }

    const secName = item.sector?.nome || 'Setor Geral';
    const percent = grandTotalAulas > 0 ? Math.round((item.total / grandTotalAulas) * 100) : 0;

    // Faixa estilizada de cabeçalho da categoria
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, currentY, 269, 7.5, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 59, 109);
    doc.text(`Categoria: ${item.category.nome}`, 18, currentY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Setor: ${secName} · ${item.labs.length} salas · ${item.total} aulas (${percent}% da ocupação geral) · ${item.total * 2}h estimadas`,
      120,
      currentY + 5
    );

    currentY += 9;

    // Subtabela: Detalhamento por Laboratório / Sala pertencente
    const labsBody = item.labs.map(({ lab, count }) => {
      const shareInCat = item.total > 0 ? ((count / item.total) * 100).toFixed(1) : '0.0';
      return [
        lab.nome,
        lab.andar || '—',
        String(lab.capacidade || 30),
        String(count),
        `${count * 2}h`,
        `${shareInCat}%`,
        lab.observacoes ? lab.observacoes.slice(0, 50) : 'Laboratório ativo',
      ];
    });

    if (labsBody.length === 0) {
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text('Nenhum laboratório individual cadastrado nesta categoria.', 18, currentY + 4);
      currentY += 8;
    } else {
      autoTable(doc, {
        startY: currentY,
        head: [
          [
            'Laboratório / Sala',
            'Andar / Localização',
            'Capacidade',
            'Aulas no Período',
            'Carga Horária',
            'Participação na Categoria',
            'Observações / Status',
          ],
        ],
        body: labsBody,
        theme: 'plain',
        headStyles: {
          fillColor: [226, 232, 240],
          textColor: [15, 23, 42],
          fontSize: 7.5,
          fontStyle: 'bold',
          cellPadding: 2,
        },
        bodyStyles: {
          fontSize: 7.5,
          cellPadding: 1.8,
          textColor: [51, 65, 85],
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: {
          0: { cellWidth: 60, fontStyle: 'bold' },
          1: { cellWidth: 35 },
          2: { cellWidth: 25, halign: 'center' },
          3: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
          4: { cellWidth: 28, halign: 'center' },
          5: { cellWidth: 35, halign: 'center' },
          6: { cellWidth: 58 },
        },
        margin: { left: 14, right: 14, bottom: 16 },
      });

      currentY = ((doc as any).lastAutoTable?.finalY || currentY) + 6;
    }

    // Se o relatório for no modo detalhado analítico, inclui a grade de aulas da categoria
    if (reportDetailLevel === 'detailed' && item.bookings.length > 0) {
      if (currentY > 165) {
        doc.addPage();
        drawHeader(10);
        currentY = 32;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(`Aulas Realizadas / Agendadas em ${item.category.nome} (${item.bookings.length} registros):`, 16, currentY);
      currentY += 3;

      const sortedCatBookings = [...item.bookings].sort((a, b) => {
        if (a.data !== b.data) return a.data.localeCompare(b.data);
        const sa = slotMap.get(a.time_slot_id)?.ordem ?? 99;
        const sb = slotMap.get(b.time_slot_id)?.ordem ?? 99;
        if (sa !== sb) return sa - sb;
        return (a.lab_nome || '').localeCompare(b.lab_nome || '');
      });

      const bookingsTableBody = sortedCatBookings.map((b) => {
        const slot = slotMap.get(b.time_slot_id);
        const st = getStatusStyle(b.status);
        const shiftLabel = SHIFT_LABELS[b.shift]?.label || b.shift;
        return [
          formatDateShortPT(b.data),
          `${shiftLabel} (${slot?.rotulo || b.time_slot_id})`,
          b.lab_nome || '—',
          b.professor || '—',
          b.disciplina || b.tema || '—',
          b.turma || '—',
          String(b.qtd_alunos || 0),
          st.label,
        ];
      });

      autoTable(doc, {
        startY: currentY,
        head: [
          [
            'Data',
            'Turno / Horário',
            'Laboratório',
            'Docente / Professor',
            'Disciplina / Tema',
            'Turma',
            'Alunos',
            'Status',
          ],
        ],
        body: bookingsTableBody,
        theme: 'striped',
        headStyles: {
          fillColor: [71, 85, 105],
          textColor: [255, 255, 255],
          fontSize: 7.2,
          fontStyle: 'bold',
          cellPadding: 1.8,
        },
        bodyStyles: {
          fontSize: 7.2,
          cellPadding: 1.8,
          textColor: [15, 23, 42],
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 32 },
          2: { cellWidth: 36, fontStyle: 'bold' },
          3: { cellWidth: 40 },
          4: { cellWidth: 62 },
          5: { cellWidth: 28 },
          6: { cellWidth: 18, halign: 'center' },
          7: { cellWidth: 33 },
        },
        margin: { left: 14, right: 14, bottom: 16 },
      });

      currentY = ((doc as any).lastAutoTable?.finalY || currentY) + 8;
    }
  }

  // Rodapé corporativo e paginação em todas as páginas
  const totalPages = (doc.internal as any).getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Linha do rodapé
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);

    // Texto institucional
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.text(
      'UNINOVE — Universidade Nove de Julho · Sistema de Gestão de Laboratórios de Saúde (LabSaúde) · Relatório de Ocupação por Categoria',
      14,
      pageHeight - 6.5
    );

    // Paginação
    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
  }

  // Nome do arquivo
  const stamp = selectedDate || now.toISOString().slice(0, 10);
  const scopeTag = targetCategoryObj
    ? targetCategoryObj.nome.toLowerCase().replace(/[^a-z0-9]/g, '_')
    : 'todas';
  doc.save(`relatorio_ocupacao_categoria_${scopeTag}_${periodFilter}_${stamp}.pdf`);
}

