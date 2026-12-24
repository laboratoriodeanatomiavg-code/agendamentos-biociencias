import { useEffect, useState } from 'react';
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

  const resetFields = () => {
    setSectorId('all');
    setStartDate('');
    setEndDate('');
    setConfirmWord('');
  };

  useEffect(() => {
    if (open) {
      resetFields();
    }
  }, [open]);

  if (!open) return null;

  const canConfirm = confirmWord.trim() === 'LIMPAR';

  const handleClose = () => {
    resetFields();
    onClose();
  };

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
      resetFields();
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
      <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Limpar Agendamentos</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Exclusão definitiva no Supabase. Esta operação é registrada na auditoria e não pode
                ser desfeita.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Setor</label>
            <div className="mt-1">
              <SearchableSelect
                size="lg"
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Data inicial</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Data final</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Digite <span className="font-mono font-bold text-rose-700">LIMPAR</span> para liberar
              a exclusão
            </label>
            <input
              type="text"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder="LIMPAR"
              className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 font-mono text-sm focus:border-rose-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm || submitting}
            onClick={() => void handleClear()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            Limpar definitivamente
          </button>
        </div>
      </div>
    </div>
  );
}
