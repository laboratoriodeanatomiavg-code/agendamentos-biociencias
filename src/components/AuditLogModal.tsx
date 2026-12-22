import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { ROLE_LABELS, type AppRole, type AuditLogEntry } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './ToastProvider';
import { SearchableSelect } from './SearchableSelect';

interface AuditLogModalProps {
  open: boolean;
  isAdmin?: boolean;
  onClose: () => void;
}

const ACTION_STYLE: Record<string, { badge: string; borderLeft: string }> = {
  INSERT: {
    badge: 'bg-blue-50 text-[#003B6D] border-blue-200',
    borderLeft: 'border-l-[#003B6D]',
  },
  UPDATE: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    borderLeft: 'border-l-emerald-600',
  },
  DELETE: {
    badge: 'bg-rose-50 text-[#D9162A] border-rose-200',
    borderLeft: 'border-l-[#D9162A]',
  },
};

export function AuditLogModal({ open, isAdmin: isAdminProp, onClose }: AuditLogModalProps) {
  const { isAdmin: authIsAdmin } = useAuth();
  const isAdmin = isAdminProp ?? authIsAdmin;
  const { showToast } = useToast();

  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [actionFilter, setActionFilter] = useState('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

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

  const handleClearHistory = async () => {
    if (!supabase || !isAdmin) return;
    setClearing(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      let cleared = false;
      let apiFailureMessage = '';

      if (token) {
        try {
          const res = await fetch('/api/audit-clear', {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (res.ok) {
            cleared = true;
          } else {
            const payload = (await res.json().catch(() => ({}))) as { error?: string };
            if (res.status === 401 || res.status === 403) {
              throw new Error(payload.error || 'Sem permissão para apagar histórico de auditoria.');
            }
            apiFailureMessage = payload.error || `Erro ${res.status}`;
          }
        } catch (apiErr) {
          if (
            apiErr instanceof Error &&
            (apiErr.message.includes('permissão') || apiErr.message.includes('administradores'))
          ) {
            throw apiErr;
          }
          apiFailureMessage = apiErr instanceof Error ? apiErr.message : 'Falha na API';
        }
      }

      if (!cleared) {
        const { error: rpcError } = await supabase.rpc('clear_audit_log_admin');
        if (!rpcError) {
          cleared = true;
        } else {
          const { error: deleteError } = await supabase
            .from('audit_log')
            .delete()
            .not('id', 'is', null);

          if (deleteError) {
            throw new Error(deleteError.message || rpcError.message || apiFailureMessage);
          }
          cleared = true;
        }
      }

      if (cleared) {
        await fetchAudit();
        showToast('success', 'Histórico limpo', 'Todo o histórico de auditoria foi apagado.');
      }
    } catch (err) {
      showToast(
        'error',
        'Erro ao limpar histórico',
        err instanceof Error ? err.message : 'Não foi possível apagar os registros.'
      );
    } finally {
      setClearing(false);
    }
  };

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xl">
          <div className="border-b border-slate-200 bg-white px-4 sm:px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <History className="h-5 w-5 text-[#003B6D] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-[#003B6D]">Histórico de Auditoria</h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Registros gravados automaticamente no PostgreSQL para criações, edições e exclusões.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#003B6D]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="flex-1 sm:flex-none sm:w-52">
                <SearchableSelect
                  ariaLabel="Filtrar ações de auditoria"
                  value={actionFilter}
                  onChange={setActionFilter}
                  options={[
                    { value: 'all', label: 'Todas as ações' },
                    { value: 'INSERT', label: 'Criações (INSERT)' },
                    { value: 'UPDATE', label: 'Alterações (UPDATE)' },
                    { value: 'DELETE', label: 'Exclusões (DELETE)' },
                  ]}
                  placeholder="Todas as ações"
                />
              </div>
              <button
                type="button"
                onClick={() => void fetchAudit()}
                disabled={loading || clearing}
                className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#003B6D] hover:bg-slate-50 disabled:opacity-50"
                aria-label="Atualizar"
                title="Atualizar"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  disabled={clearing || loading}
                  onClick={() => setConfirmClearOpen(true)}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D9162A] hover:bg-[#b51222] px-3 text-xs font-semibold text-white transition-colors whitespace-nowrap disabled:opacity-50 w-full sm:w-auto sm:ml-auto"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Limpar Histórico
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto bg-slate-50/40 p-4 sm:p-5">
            {loading ? (
              <div className="flex items-center gap-2 py-10 text-sm text-[#003B6D]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando histórico...
              </div>
            ) : entries.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Nenhum evento registrado ainda.
              </div>
            ) : (
              <div className="space-y-3">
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

                  const style = ACTION_STYLE[entry.acao] || {
                    badge: 'bg-slate-100 text-slate-700 border-slate-200',
                    borderLeft: 'border-l-[#003B6D]',
                  };

                  return (
                    <div
                      key={entry.id}
                      className={`rounded-lg border border-slate-200 border-l-4 ${style.borderLeft} bg-white p-3.5 sm:p-4 text-xs shadow-2xs`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                          <span
                            className={`inline-flex shrink-0 items-center rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${style.badge}`}
                          >
                            {entry.acao}
                          </span>
                          <span className="font-bold text-[#003B6D] break-words">
                            {entry.actor_nome || 'Sistema'}
                          </span>
                          {entry.actor_papel && (
                            <span className="text-slate-500">
                              ({ROLE_LABELS[entry.actor_papel as AppRole] || entry.actor_papel})
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                          {new Date(entry.created_at).toLocaleString('pt-BR')}
                        </span>
                      </div>
                      {summary && (
                        <p className="mt-2 text-slate-700 leading-relaxed break-words">
                          {summary}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-4 sm:px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg bg-[#003B6D] hover:bg-[#002f56] px-4 text-xs font-semibold text-white transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Limpar Histórico de Auditoria"
        description="Tem certeza que deseja apagar todo o histórico de auditoria? Esta ação não pode ser desfeita."
        confirmLabel="Apagar Histórico"
        cancelLabel="Cancelar"
        danger
        onConfirm={handleClearHistory}
        onClose={() => setConfirmClearOpen(false)}
      />
    </>
  );
}
