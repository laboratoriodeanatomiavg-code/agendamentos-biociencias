import { useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Sector } from '../types';
import { useToast } from './ToastProvider';
import { SearchableSelect } from './SearchableSelect';

interface ClearDataModalProps {
  open: boolean;
  sectors: Sector[];
  onRefreshAll: () => Promise<void>;
  onClose: () => void;
}

export function ClearDataModal({
  open,
  sectors,
  onRefreshAll,
  onClose,
}: ClearDataModalProps) {
  const { showToast } = useToast();
  const [sectorId, setSectorId] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const canConfirm = confirmWord.trim().toUpperCase() === 'LIMPAR';

  const handleClear = async () => {
    if (!supabase || !canConfirm) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('clear_bookings_admin', {
        p_sector_id: sectorId === 'all' ? null : sectorId,
        p_start_date: startDate || null,
        p_end_date: endDate || null,
      });

      if (error) throw new Error(error.message);
      await onRefreshAll();
      setConfirmWord('');
      showToast('success', 'Limpeza concluída', `${Number(data || 0)} agendamento(s) excluído(s).`);
      onClose();
    } catch (err) {
      showToast('error', 'Erro ao limpar dados', err instanceof Error ? err.message : '');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-3.5 sm:p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">Limpar Agendamentos</h2>
              <p className="mt-1 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                Exclusão definitiva no Supabase. Esta operação é registrada na auditoria e não pode
                ser desfeita.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Setor</label>
            <div className="mt-1">
              <SearchableSelect
                size="sm"
                ariaLabel="Setor"
                value={sectorId}
                onChange={setSectorId}
                options={[
                  { value: 'all', label: 'Todos os setores' },
                  ...sectors.map((s) => ({ value: s.id, label: s.nome })),
                ]}
                placeholder="Todos os setores"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Data inicial</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 px-2.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Data final</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 px-2.5 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Digite <span className="font-mono font-semibold text-rose-700">LIMPAR</span> para liberar
              a exclusão
            </label>
            <input
              type="text"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder="LIMPAR"
              className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 px-2.5 font-mono text-xs uppercase focus:border-rose-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm || submitting}
            onClick={() => void handleClear()}
            className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 rounded-lg bg-[#D9162A]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#D9162A] disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            Limpar definitivamente
          </button>
        </div>
      </div>
    </div>
  );
}
