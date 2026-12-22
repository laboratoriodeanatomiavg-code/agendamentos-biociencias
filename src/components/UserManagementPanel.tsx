import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_LABELS, type AppRole, type AppUserRecord } from '../types';
import { useToast } from './ToastProvider';
import { ChangePinModal } from './ChangePinModal';
import { SearchableSelect } from './SearchableSelect';
import { ListSearchBar } from './ListSearchBar';
import { toUppercaseTitle, toTitleCase, normalizeSearchText } from '../utils/textUtils';

export function UserManagementPanel() {
  const { isAdmin, sessionUser, refreshDirectory } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<AppUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [nome, setNome] = useState('');
  const [papel, setPapel] = useState<AppRole>('coordenador');
  const [pin, setPin] = useState('');

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPin, setResetPin] = useState('');
  const [changePinModalOpen, setChangePinModalOpen] = useState(false);

  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [generatedPinModal, setGeneratedPinModal] = useState<{
    userId: string;
    userName: string;
    temporaryPin: string;
  } | null>(null);
  const [copiedPin, setCopiedPin] = useState(false);

  const [deleteTargetUser, setDeleteTargetUser] = useState<AppUserRecord | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const getToken = useCallback(async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      return data.session.access_token;
    }
    const { data: refreshed } = await supabase.auth.refreshSession();
    return refreshed.session?.access_token || null;
  }, []);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { users?: AppUserRecord[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Falha ao carregar usuários.');
      setUsers(data.users || []);
    } catch (err) {
      showToast('error', 'Erro ao carregar usuários', err instanceof Error ? err.message : '');
    } finally {
      setLoading(false);
    }
  }, [getToken, isAdmin, showToast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nome.trim().length < 2 || pin.trim().length < 6) {
      showToast('warning', 'Campos inválidos', 'Informe nome (mín. 2) e PIN (mín. 6 caracteres).');
      return;
    }

    setSaving(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nome: nome.trim(), papel, pin: pin.trim() }),
      });
      const data = (await res.json()) as { user?: AppUserRecord; error?: string };
      if (!res.ok) throw new Error(data.error || 'Erro ao cadastrar usuário.');

      setNome('');
      setPin('');
      setPapel('coordenador');
      showToast('success', 'Usuário cadastrado', `${data.user?.nome} adicionado com sucesso.`);
      await Promise.all([loadUsers(), refreshDirectory()]);
    } catch (err) {
      showToast('error', 'Erro ao criar usuário', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (
    userId: string,
    patch: { papel?: AppRole; ativo?: boolean; pin?: string }
  ) => {
    setSaving(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: userId, ...patch }),
      });
      const data = (await res.json()) as { user?: AppUserRecord; error?: string };
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar usuário.');

      showToast('success', 'Usuário atualizado');
      setResetTargetId(null);
      setResetPin('');
      await Promise.all([loadUsers(), refreshDirectory()]);
    } catch (err) {
      showToast('error', 'Falha ao atualizar', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleAdminResetPin = async (targetUser: AppUserRecord) => {
    if (!supabase) {
      showToast('error', 'Erro de configuração', 'Cliente Supabase não inicializado.');
      return;
    }

    setResettingUserId(targetUser.id);
    try {
      const { data, error } = await supabase.rpc('admin_reset_user_pin', {
        p_user_id: targetUser.id,
      });

      if (error) {
        throw new Error(error.message || 'Não foi possível resetar o PIN do usuário.');
      }

      const temporaryPin = typeof data === 'string' ? data : String(data ?? '');
      if (!temporaryPin) {
        throw new Error('A função RPC não retornou o PIN temporário.');
      }

      setUsers((prev) =>
        prev.map((item) =>
          item.id === targetUser.id
            ? {
                ...item,
                pin_reset_pendente: true,
                pin_expira_em: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
              }
            : item
        )
      );

      setCopiedPin(false);
      setGeneratedPinModal({
        userId: targetUser.id,
        userName: targetUser.nome,
        temporaryPin,
      });
      showToast(
        'success',
        'PIN temporário gerado',
        `PIN resetado para ${targetUser.nome}. Copie e entregue ao usuário.`
      );
      await loadUsers();
    } catch (err) {
      showToast('error', 'Erro ao resetar PIN', err instanceof Error ? err.message : '');
    } finally {
      setResettingUserId(null);
    }
  };

  const handleCopyTemporaryPin = async () => {
    if (!generatedPinModal) return;
    const textToCopy = generatedPinModal.temporaryPin;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = textToCopy;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!copied) throw new Error('Falha ao copiar');
      }
      setCopiedPin(true);
      showToast('success', 'PIN copiado', 'O PIN temporário foi copiado para a área de transferência.');
      setTimeout(() => setCopiedPin(false), 2500);
    } catch {
      showToast('warning', 'Não foi possível copiar automaticamente', 'Selecione o PIN e copie manualmente.');
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setDeletingUser(true);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error('Sessão expirada. Faça login novamente.');
      }

      const res = await fetch('/api/delete-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ user_id: deleteTargetUser.id }),
      });

      const rawText = await res.text();
      let data: { success?: boolean; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { success?: boolean; error?: string }) : {};
      } catch {
        throw new Error(`Resposta inesperada do servidor (${res.status}).`);
      }

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao excluir usuário.');
      }

      showToast('success', 'Usuário excluído', `${deleteTargetUser.nome} foi removido com sucesso.`);
      setDeleteTargetUser(null);
      await Promise.all([loadUsers(), refreshDirectory()]);
    } catch (err) {
      showToast('error', 'Falha ao excluir', err instanceof Error ? err.message : '');
    } finally {
      setDeletingUser(false);
    }
  };

  useEffect(() => {
    if (!generatedPinModal && !deleteTargetUser) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (generatedPinModal) setGeneratedPinModal(null);
        if (deleteTargetUser && !deletingUser) setDeleteTargetUser(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [generatedPinModal, deleteTargetUser, deletingUser]);

  const filteredUsers = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return users;
    return users.filter((u) => {
      const fields = [u.nome, u.id, u.papel, ROLE_LABELS[u.papel], u.ativo ? 'Ativo' : 'Inativo'];
      return fields.some((field) => normalizeSearchText(field).includes(q));
    });
  }, [users, searchQuery]);

  if (!isAdmin) return null;

  return (
    <section className="rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">{toUppercaseTitle('Usuários e Permissões')}</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              PINs armazenados com hash bcrypt; troca de papel ou desativação aplica imediatamente
              via RLS.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Atualizar
        </button>
      </div>

      <form
        onSubmit={handleCreateUser}
        className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
      >
        <div className="sm:col-span-5">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-700">Nome completo</label>
          <input
            type="text"
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Profa. Marina Costa"
            className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200/80 px-2.5 text-xs text-slate-900 focus:border-[#003B6D] focus:outline-none"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-700">Papel</label>
          <div className="mt-1">
            <SearchableSelect
              size="sm"
              ariaLabel="Papel do usuário"
              value={papel}
              onChange={(val) => setPapel(val as AppRole)}
              options={[
                { value: 'coordenador', label: ROLE_LABELS.coordenador },
                { value: 'consulta', label: ROLE_LABELS.consulta },
                { value: 'admin', label: ROLE_LABELS.admin },
              ]}
              placeholder="Selecione o papel..."
            />
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-700">PIN</label>
          <input
            type="password"
            inputMode="numeric"
            required
            minLength={6}
            maxLength={16}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="6+ dígitos"
            className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200/80 px-2.5 font-mono text-xs focus:border-[#003B6D] focus:outline-none"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Salvando...
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Adicionar
              </>
            )}
          </button>
        </div>
      </form>

      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-2">
        <ListSearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Pesquisar usuário por nome, papel, status ou ID..."
          ariaLabel="Pesquisar usuários cadastrados"
          className="flex-1"
        />
        <span className="inline-flex h-6 px-2 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-800 tabular-nums shrink-0 self-start sm:self-center">
          {searchQuery.trim() ? `${filteredUsers.length} / ${users.length}` : users.length}
        </span>
      </div>

      <div className="mt-3 overflow-x-auto">
        {loading ? (
          <div className="flex items-center gap-1.5 py-5 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando usuários...
          </div>
        ) : users.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">Nenhum usuário cadastrado.</div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Nenhum item encontrado para &ldquo;{searchQuery.trim()}&rdquo;.
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-normal text-slate-500">
                <th className="py-2 pr-3">Nome</th>
                <th className="py-2 pr-3">Papel</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="py-2 pr-3 text-xs font-semibold text-slate-900">
                    {toTitleCase(u.nome)}
                    {u.id === sessionUser?.id && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">(você)</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="w-40">
                      <SearchableSelect
                        size="sm"
                        ariaLabel={`Papel de ${u.nome}`}
                        value={u.papel}
                        disabled={saving}
                        onChange={(val) =>
                          void handleUpdateUser(u.id, { papel: val as AppRole })
                        }
                        options={[
                          { value: 'admin', label: ROLE_LABELS.admin },
                          { value: 'coordenador', label: ROLE_LABELS.coordenador },
                          { value: 'consulta', label: ROLE_LABELS.consulta },
                        ]}
                        placeholder="Papel..."
                      />
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs font-semibold">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {u.ativo ? (
                        <span className="text-emerald-700">Ativo</span>
                      ) : (
                        <span className="text-slate-400">Inativo</span>
                      )}
                      {(() => {
                        const expMs = u.pin_expira_em ? new Date(u.pin_expira_em).getTime() : NaN;
                        const isExpired = Number.isFinite(expMs) && expMs < Date.now();
                        if (isExpired) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700"
                              title="O PIN temporário ou atual deste usuário expirou"
                            >
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              PIN expirado
                            </span>
                          );
                        }
                        if (u.pin_reset_pendente) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"
                              title="Usuário possui PIN temporário e precisará alterá-lo"
                            >
                              <Clock className="h-3 w-3 shrink-0" />
                              PIN pendente
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </td>
                  <td className="py-2 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={saving || resettingUserId === u.id}
                          onClick={() => void handleAdminResetPin(u)}
                          className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] sm:text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 transition-colors"
                        >
                          {resettingUserId === u.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          Resetar PIN
                        </button>
                      )}
                      {u.id === sessionUser?.id && (
                        <button
                          type="button"
                          onClick={() => setChangePinModalOpen(true)}
                          className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1 rounded-lg border border-[#003B6D]/25 bg-[#003B6D]/10 px-2.5 text-[11px] sm:text-xs font-semibold text-[#003B6D] hover:bg-[#003B6D]/15 transition-colors"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Alterar meu PIN
                        </button>
                      )}

                      {resetTargetId === u.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="password"
                            inputMode="numeric"
                            value={resetPin}
                            onChange={(e) => setResetPin(e.target.value)}
                            placeholder="Novo PIN (6+)"
                            className="w-24 min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 px-2 font-mono text-xs"
                          />
                          <button
                            type="button"
                            disabled={saving || resetPin.trim().length < 6}
                            onClick={() => void handleUpdateUser(u.id, { pin: resetPin.trim() })}
                            className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-50"
                          >
                            {saving && <Loader2 className="h-3 w-3 animate-spin" />}
                            {saving ? 'Salvando...' : 'Salvar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetId(null);
                              setResetPin('');
                            }}
                            className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs text-slate-700 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setResetTargetId(u.id);
                            setResetPin('');
                          }}
                          className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Redefinir PIN
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleUpdateUser(u.id, { ativo: !u.ativo })}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {u.ativo ? (
                          <>
                            <UserX className="h-3.5 w-3.5 text-rose-600" />
                            Desativar
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                            Reativar
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={saving || deletingUser || u.id === sessionUser?.id}
                        onClick={() => setDeleteTargetUser(u)}
                        className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/60 px-2.5 text-[11px] sm:text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={
                          u.id === sessionUser?.id
                            ? 'Você não pode excluir o próprio usuário'
                            : 'Excluir usuário'
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ChangePinModal
        open={changePinModalOpen}
        onClose={() => setChangePinModalOpen(false)}
        userName={sessionUser?.nome}
        userRole={sessionUser?.papel ? ROLE_LABELS[sessionUser.papel] : ROLE_LABELS.admin}
      />

      {generatedPinModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGeneratedPinModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="temp-pin-modal-title"
            className="w-full max-w-md rounded-xl border border-slate-200/80 bg-white p-3 sm:p-4 shadow-2xs text-slate-800"
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="temp-pin-modal-title" className="text-sm sm:text-base font-semibold text-slate-900">
                    PIN Temporário Gerado
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Usuário: <span className="font-semibold text-slate-700">{generatedPinModal.userName}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGeneratedPinModal(null)}
                aria-label="Fechar"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-normal text-slate-500">
                  PIN temporário de 6 dígitos
                </p>
                <div className="mt-1.5 font-mono text-2xl font-semibold tracking-[0.3em] text-slate-900 select-all">
                  {generatedPinModal.temporaryPin}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyTemporaryPin()}
                  className="mt-2 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  {copiedPin ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar PIN
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950 leading-relaxed">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Entregue este PIN ao usuário. Ele deverá alterá-lo no próximo login.
                  </p>
                  <p className="mt-1 text-amber-900/90">
                    Este PIN temporário tem validade de <strong>7 dias</strong>.
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setGeneratedPinModal(null)}
                  className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] transition-colors"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {deleteTargetUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingUser) {
              setDeleteTargetUser(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-user-modal-title"
            className="w-full max-w-md rounded-xl border border-slate-200/80 bg-white p-3 sm:p-4 shadow-2xs space-y-2.5"
          >
            <h3 id="delete-user-modal-title" className="text-sm sm:text-base font-semibold text-slate-900">
              Excluir "{deleteTargetUser.nome}"?
            </h3>
            <p className="text-xs text-slate-600">
              Tem certeza que deseja excluir este usuário? Esta ação removerá o acesso permanentemente e não pode ser desfeita.
            </p>
            <div className="flex items-center justify-end gap-1.5 pt-1">
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => setDeleteTargetUser(null)}
                className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => void handleConfirmDeleteUser()}
                className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-[#D9162A]/90 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#D9162A] disabled:opacity-60 shadow-none"
              >
                {deletingUser && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {deletingUser ? 'Excluindo...' : 'Excluir usuário'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
