import React, { useState } from 'react';
import { FlaskConical, KeyRound, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  coordenador: 'Coordenador',
  consulta: 'Consulta',
};

export function LoginScreen() {
  const { availableUsers, needsSetup, authError, setupFirstAdmin, loginWithPin, refreshDirectory } =
    useAuth();
  const { showToast } = useToast();

  // Login padrão: nenhum usuário pré-selecionado, nenhum PIN padrão
  const [selectedUserId, setSelectedUserId] = useState('');
  const [pin, setPin] = useState('');

  // Primeiro acesso (quando app_users está vazia)
  const [adminName, setAdminName] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [adminPinConfirm, setAdminPinConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleFirstAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = adminName.trim();
    const trimmedPin = adminPin.trim();
    if (trimmedName.length < 2) {
      setFormError('Informe o nome completo do administrador (mínimo 2 caracteres).');
      return;
    }
    if (trimmedPin.length < 4) {
      setFormError('O PIN deve conter pelo menos 4 dígitos ou caracteres.');
      return;
    }
    if (trimmedPin !== adminPinConfirm.trim()) {
      setFormError('A confirmação do PIN não confere.');
      return;
    }

    setSubmitting(true);
    try {
      await setupFirstAdmin(trimmedName, trimmedPin);
      showToast('success', 'Administrador inicial cadastrado', `Bem-vindo, ${trimmedName}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao configurar administrador.';
      setFormError(msg);
      showToast('error', 'Falha no primeiro acesso', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedUserId) {
      setFormError('Selecione seu nome na lista de usuários.');
      return;
    }
    if (pin.trim().length < 4) {
      setFormError('Digite seu PIN de acesso.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithPin(selectedUserId, pin.trim());
      setPin('');
      showToast('success', 'Sessão iniciada');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível entrar.';
      setFormError(msg);
      setPin('');
      showToast('error', 'Acesso negado', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <div className="h-1.5 w-full grid grid-cols-4">
        <div className="bg-amber-500" />
        <div className="bg-blue-600" />
        <div className="bg-rose-500" />
        <div className="bg-emerald-600" />
      </div>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Coordenação Acadêmica
              </p>
              <h1 className="text-lg font-bold text-slate-900 leading-tight">
                Agendamento de Laboratórios de Saúde
              </h1>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 border-b border-slate-100 pb-4">
            <span>Anatomia</span>
            <span>·</span>
            <span>Biociências</span>
            <span>·</span>
            <span>Odontologia</span>
            <span>·</span>
            <span>Educação Física</span>
          </div>

          {authError && (
            <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              <p className="font-semibold">Erro de conexão com o banco</p>
              <p className="mt-1">{authError}</p>
              <button
                type="button"
                onClick={() => void refreshDirectory()}
                className="mt-2 inline-flex items-center font-semibold underline hover:text-rose-950"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={handleFirstAdminSubmit} className="mt-6 space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldCheck className="h-4 w-4 text-amber-700" />
                  Primeiro acesso do sistema
                </div>
                <p className="mt-1 leading-relaxed">
                  Nenhum usuário cadastrado ainda. Defina o administrador inicial que poderá
                  cadastrar coordenadores e perfis de consulta.
                </p>
              </div>

              <div>
                <label
                  htmlFor="setup-admin-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                >
                  Nome do administrador
                </label>
                <input
                  id="setup-admin-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Ex.: Coordenação Geral"
                  className="mt-1.5 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="setup-admin-pin"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                  >
                    PIN de acesso
                  </label>
                  <input
                    id="setup-admin-pin"
                    type="password"
                    inputMode="numeric"
                    required
                    minLength={4}
                    maxLength={16}
                    autoComplete="new-password"
                    value={adminPin}
                    onChange={(e) => setAdminPin(e.target.value)}
                    placeholder="Mín. 4 dígitos"
                    className="mt-1.5 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-admin-pin-confirm"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                  >
                    Confirmar PIN
                  </label>
                  <input
                    id="setup-admin-pin-confirm"
                    type="password"
                    inputMode="numeric"
                    required
                    minLength={4}
                    maxLength={16}
                    autoComplete="new-password"
                    value={adminPinConfirm}
                    onChange={(e) => setAdminPinConfirm(e.target.value)}
                    placeholder="Repita o PIN"
                    className="mt-1.5 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-700">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Criando administrador...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Criar administrador e entrar
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-user-select"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                >
                  Usuário
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="login-user-select"
                    required
                    value={selectedUserId}
                    onChange={(e) => {
                      setSelectedUserId(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  >
                    <option value="">Selecione seu nome...</option>
                    {availableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({ROLE_LABELS[u.papel] || u.papel})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-pin-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                >
                  PIN de acesso
                </label>
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-pin-input"
                    type="password"
                    inputMode="numeric"
                    required
                    autoComplete="current-password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Digite seu PIN"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-700">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || availableUsers.length === 0}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Autenticando...
                  </>
                ) : (
                  <>
                    <UserCheck className="h-4 w-4" />
                    Entrar
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500">
        Sincronização direta com Supabase · Acesso protegido por RLS
      </footer>
    </div>
  );
}
