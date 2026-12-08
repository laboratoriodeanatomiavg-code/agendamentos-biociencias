import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FlaskConical,
  Layers,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import type { Booking, Lab, LabCategory, Sector, TimeSlot } from '../types';
import { exportCategoryOccupancyPDF } from '../utils/pdfExport';
import { useToast } from './ToastProvider';

export interface CategoryReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: LabCategory[];
  sectors: Sector[];
  labs: Lab[];
  bookings: Booking[];
  timeSlots: TimeSlot[];
  selectedDate: string;
  initialPeriod?: 'semester' | 'month' | 'all';
  initialCategoryId?: string;
  userName?: string;
  onPrintPreview?: (period: 'semester' | 'month' | 'all', sectorId: string, categoryId: string) => void;
}

export function CategoryReportModal({
  isOpen,
  onClose,
  categories,
  sectors,
  labs,
  bookings,
  timeSlots,
  selectedDate,
  initialPeriod = 'semester',
  initialCategoryId = 'all',
  userName,
  onPrintPreview,
}: CategoryReportModalProps) {
  const { showToast } = useToast();

  const [period, setPeriod] = useState<'semester' | 'month' | 'all'>(initialPeriod);
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryId);
  const [detailLevel, setDetailLevel] = useState<'summary' | 'detailed'>('summary');
  const [isGenerating, setIsGenerating] = useState(false);

  // Sincroniza parâmetros quando o modal abre com uma categoria pré-selecionada
  React.useEffect(() => {
    if (isOpen) {
      if (initialCategoryId && initialCategoryId !== 'all') {
        setCategoryFilter(initialCategoryId);
        const cat = categories.find((c) => c.id === initialCategoryId);
        if (cat && cat.sector_id) {
          setSectorFilter(cat.sector_id);
        }
      } else {
        setCategoryFilter('all');
      }
      if (initialPeriod) {
        setPeriod(initialPeriod);
      }
    }
  }, [isOpen, initialCategoryId, initialPeriod, categories]);

  // Lista de categorias filtradas pelo setor selecionado
  const availableCategories = useMemo(() => {
    if (sectorFilter === 'all') return categories;
    return categories.filter((c) => c.sector_id === sectorFilter);
  }, [categories, sectorFilter]);

  // Se o setor mudar e a categoria selecionada não pertencer a ele, redefine para 'all'
  const handleSectorChange = (newSector: string) => {
    setSectorFilter(newSector);
    if (newSector !== 'all' && categoryFilter !== 'all') {
      const match = categories.find((c) => c.id === categoryFilter);
      if (match && match.sector_id !== newSector) {
        setCategoryFilter('all');
      }
    }
  };

  // Preview em tempo real da apuração
  const previewStats = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const isS1 = currentMonth <= 5;

    const filtered = bookings.filter((b) => {
      if (b.status === 'cancelada') return false;
      if (!b.data) return false;

      if (sectorFilter !== 'all' && b.sector_id !== sectorFilter) {
        return false;
      }

      if (period === 'month') {
        const targetYM = selectedDate
          ? selectedDate.slice(0, 7)
          : `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
        return b.data.startsWith(targetYM);
      } else if (period === 'semester') {
        const [yStr, mStr] = b.data.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10) - 1;
        const refYear = selectedDate ? parseInt(selectedDate.split('-')[0], 10) : currentYear;
        if (y !== refYear) return false;
        const bIsS1 = m <= 5;
        const refIsS1 = selectedDate ? parseInt(selectedDate.split('-')[1], 10) - 1 <= 5 : isS1;
        return bIsS1 === refIsS1;
      }
      return true;
    });

    const activeCatIds = new Set(
      categoryFilter === 'all'
        ? availableCategories.map((c) => c.id)
        : [categoryFilter]
    );

    const relevantLabs = labs.filter((l) => {
      if (sectorFilter !== 'all') {
        const cat = categories.find((c) => c.id === l.category_id);
        if (cat && cat.sector_id !== sectorFilter) return false;
      }
      if (categoryFilter !== 'all') {
        return l.category_id === categoryFilter;
      }
      return true;
    });

    const relevantLabIds = new Set(relevantLabs.map((l) => l.id));

    let matchedAulas = 0;
    for (const b of filtered) {
      if (b.lab_id && relevantLabIds.has(b.lab_id)) {
        matchedAulas++;
      } else if (b.categoria && activeCatIds.has(b.categoria)) {
        matchedAulas++;
      } else if (categoryFilter === 'all') {
        matchedAulas++;
      }
    }

    const categoriesCount = categoryFilter === 'all' ? availableCategories.length : 1;

    return {
      aulasCount: matchedAulas,
      horasEstimadas: matchedAulas * 2,
      labsCount: relevantLabs.length,
      categoriesCount,
    };
  }, [
    bookings,
    labs,
    categories,
    availableCategories,
    period,
    sectorFilter,
    categoryFilter,
    selectedDate,
  ]);

  if (!isOpen) return null;

  const handleGeneratePDF = () => {
    setIsGenerating(true);
    try {
      exportCategoryOccupancyPDF({
        periodFilter: period,
        selectedDate,
        selectedSectorId: sectorFilter,
        targetCategoryId: categoryFilter,
        reportDetailLevel: detailLevel,
        categories,
        sectors,
        labs,
        bookings,
        timeSlots,
        userName,
      });

      showToast(
        'success',
        'Relatório PDF gerado com sucesso!',
        'O download do relatório de ocupação por categoria foi iniciado.'
      );
      onClose();
    } catch (err) {
      console.error('Erro ao gerar relatório de ocupação em PDF:', err);
      showToast(
        'error',
        'Erro ao gerar PDF',
        err instanceof Error ? err.message : 'Tente novamente ou use a opção de impressão.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrint = () => {
    if (onPrintPreview) {
      onPrintPreview(period, sectorFilter, categoryFilter);
    } else {
      window.print();
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-category-report-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-[2px] overflow-hidden"
    >
      <div className="relative flex flex-col w-full max-w-2xl max-h-[92vh] supports-[max-height:92dvh]:max-h-[92dvh] rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all overflow-hidden my-auto">
        {/* Topo institucional com cor UNINOVE - Fixo no topo do modal para nunca cortar no celular */}
        <div className="shrink-0 bg-[#003B6D] px-4 py-3 sm:px-6 sm:py-4 text-white flex items-center justify-between gap-3 border-b border-white/10 shadow-xs">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white shadow-xs border border-white/15">
              <Layers className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="text-[9px] sm:text-[10px] font-bold tracking-wider uppercase text-blue-200 truncate">
                  Relatório Institucional · UNINOVE
                </span>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
              </div>
              <h2 id="modal-category-report-title" className="text-sm sm:text-base font-bold text-white tracking-tight leading-tight truncate">
                Gerar Relatório de Ocupação por Laboratório
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corpo do formulário com rolagem independente suave */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 sm:space-y-5 text-xs text-slate-700">
          {/* 1. Seleção de Período */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-[#003B6D]" />
              <span>Período de Apuração</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPeriod('semester')}
                className={`py-2 px-3 rounded-lg border text-left font-semibold transition-all ${
                  period === 'semester'
                    ? 'border-[#003B6D] bg-blue-50/80 text-[#003B6D] ring-2 ring-[#003B6D]/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                }`}
              >
                <div className="font-bold text-xs sm:text-sm">Semestre Atual</div>
                <div className="text-[10px] text-slate-500 font-normal">Semestre acadêmico vigente</div>
              </button>
              <button
                type="button"
                onClick={() => setPeriod('month')}
                className={`py-2 px-3 rounded-lg border text-left font-semibold transition-all ${
                  period === 'month'
                    ? 'border-[#003B6D] bg-blue-50/80 text-[#003B6D] ring-2 ring-[#003B6D]/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                }`}
              >
                <div className="font-bold text-xs sm:text-sm">Mês Vigente</div>
                <div className="text-[10px] text-slate-500 font-normal">Mês atual selecionado</div>
              </button>
              <button
                type="button"
                onClick={() => setPeriod('all')}
                className={`py-2 px-3 rounded-lg border text-left font-semibold transition-all ${
                  period === 'all'
                    ? 'border-[#003B6D] bg-blue-50/80 text-[#003B6D] ring-2 ring-[#003B6D]/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                }`}
              >
                <div className="font-bold text-xs sm:text-sm">Todo o Período</div>
                <div className="text-[10px] text-slate-500 font-normal">Todos os registros salvos</div>
              </button>
            </div>
          </div>

          {/* 2. Seleção de Setor e Categoria */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1.5">
              <label htmlFor="filter-setor" className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-slate-500" />
                <span>Setor Acadêmico</span>
              </label>
              <select
                id="filter-setor"
                value={sectorFilter}
                onChange={(e) => handleSectorChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-2xs focus:border-[#003B6D] focus:ring-1 focus:ring-[#003B6D]"
              >
                <option value="all">Todos os Setores (Geral)</option>
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-categoria" className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-slate-500" />
                <span>Categoria de Laboratório</span>
              </label>
              <select
                id="filter-categoria"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-2xs focus:border-[#003B6D] focus:ring-1 focus:ring-[#003B6D]"
              >
                <option value="all">Todas as Categorias ({availableCategories.length})</option>
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. Nível de Detalhamento do Relatório */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-[#003B6D]" />
              <span>Nível de Detalhamento no PDF</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setDetailLevel('summary')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  detailLevel === 'summary'
                    ? 'border-[#003B6D] bg-blue-50/60 ring-2 ring-[#003B6D]/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-900 text-xs">Sintético / Executivo</div>
                  <span className="text-[10px] bg-blue-100 text-[#003B6D] px-2 py-0.5 rounded-full font-bold">
                    Recomendado
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Quadro Geral Consolidado, KPIs de Demanda, Horas Práticas e capacidade individual de cada sala.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setDetailLevel('detailed')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  detailLevel === 'detailed'
                    ? 'border-[#003B6D] bg-blue-50/60 ring-2 ring-[#003B6D]/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-900 text-xs">Analítico / Detalhado</div>
                  <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold">
                    Completo
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Inclui o Quadro Geral + relação completa de todas as aulas agendadas, docentes, turmas e disciplinas.
                </p>
              </button>
            </div>
          </div>

          {/* 4. Quadro de Indicadores do Relatório (Preview dos Dados) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4 space-y-2">
            <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide flex items-center justify-between">
              <span>Escopo deste Relatório</span>
              <span className="text-emerald-700 font-semibold flex items-center gap-1 text-[11px]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Pronto para emissão
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-1">
              <div className="bg-white p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] text-slate-500 font-medium">Categorias</div>
                <div className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                  {previewStats.categoriesCount}
                </div>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] text-slate-500 font-medium">Salas / Labs</div>
                <div className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                  {previewStats.labsCount}
                </div>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] text-slate-500 font-medium">Aulas Apuradas</div>
                <div className="text-sm sm:text-base font-bold text-[#003B6D] mt-0.5">
                  {previewStats.aulasCount}
                </div>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] text-slate-500 font-medium">Horas Estimadas</div>
                <div className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                  {previewStats.horasEstimadas}h
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Rodapé do Modal - Fixo na base para sempre estar acessível */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-50/95 px-4 py-3 sm:px-6 sm:py-4 flex flex-col-reverse sm:flex-row items-center justify-between gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
          >
            Cancelar
          </button>

          <div className="flex w-full sm:w-auto items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors shadow-2xs"
              title="Abrir pré-visualização para impressão"
            >
              <Printer className="h-4 w-4 text-slate-600" />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={handleGeneratePDF}
              disabled={isGenerating}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-[#003B6D] text-xs font-bold text-white hover:bg-[#002e54] transition-colors shadow-xs disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{isGenerating ? 'Gerando...' : 'Baixar Relatório (PDF)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
