import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RefreshCw, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { AuditLogEntry } from '../types';
import { useToast } from './ToastProvider';

interface AuditLogModalProps {
  open: boolean;
  onClose: () => void;
}

const ACTION_BADGE: Record<string, string> = {
  INSERT: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  UPDATE: 'bg-blue-50 text-blue-800 border-blue-200',
  DELETE: 'bg-rose-50 text-rose-800 border-rose-200',
};

export function AuditLogModal({ open, onClose }: AuditLogModalProps) {
  const { showToast } = useToast();
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionFilter, setActionFilter] = useState('all');

  const fetchAudit = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      let query = supabase
        .from('audit_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150);

      if (actionFilter !== 'all') {
        query = query.eq('acao', actionFilter);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      setEntries((data ?? []) as AuditLogEntry[]);
    } catch (err) {
      showToast('error', 'Erro ao carregar auditoria', err instanceof Error ? err.message : '');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, showToast]);

  useEffect(() => {
    if (open) {
      void fetchAudit();
    }
  }, [open, fetchAudit]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-slate-800" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Histórico de Auditoria</h2>
              <p className="text-xs text-slate-500">
                Registros gravados automaticamente no PostgreSQL para criações, edições e exclusões.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium"
            >
              <option value="all">Todas as ações</option>
              <option value="INSERT">Criações (INSERT)</option>
              <option value="UPDATE">Alterações (UPDATE)</option>
              <option value="DELETE">Exclusões (DELETE)</option>
            </select>
            <button
              type="button"
              onClick={() => void fetchAudit()}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Atualizar"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando histórico...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Nenhum evento registrado ainda.
            </div>
          ) : (
            <div className="space-y-2.5">
              {entries.map((entry) => {
                const snap = (entry.dados_novos || entry.dados_anteriores || {}) as Record<
                  string,
                  unknown
                >;
                const summary = [
                  snap.data ? String(snap.data) : '',
                  snap.lab_nome ? String(snap.lab_nome) : '',
                  snap.professor ? String(snap.professor) : '',
                  snap.disciplina ? String(snap.disciplina) : '',
                  snap.status ? `(${String(snap.status)})` : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${
                            ACTION_BADGE[entry.acao] || 'bg-slate-100'
                          }`}
                        >
                          {entry.acao}
                        </span>
                        <span className="font-bold text-slate-900">
                          {entry.actor_nome || 'Sistema'}
                        </span>
                        {entry.actor_papel && (
                          <span className="text-slate-500">({entry.actor_papel})</span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {new Date(entry.created_at).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    {summary && <p className="mt-1.5 text-slate-700">{summary}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end border-t border-slate-200 px-5 py-3 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
