import React, { useState } from 'react';
import { AlertCircle, KeyRound, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';

export function LoginScreen() {
  const { needsSetup, authError, setupFirstAdmin, loginWithPin, refreshDirectory } = useAuth();
  const { showToast } = useToast();

  // Login padrão
  const [loginName, setLoginName] = useState('');
  const [pin, setPin] = useState('');

  // Primeiro acesso (quando app_users está vazia)
  const [adminName, setAdminName] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [adminPinConfirm, setAdminPinConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorCode, setFormErrorCode] = useState<string | null>(null);

  const handleFirstAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = adminName.trim();
    const trimmedPin = adminPin.trim();
    if (trimmedName.length < 2) {
      setFormError('Informe o nome completo do administrador (mínimo 2 caracteres).');
      return;
    }
    if (trimmedPin.length < 6) {
      setFormError('O PIN deve conter pelo menos 6 dígitos ou caracteres.');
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
    setFormErrorCode(null);

    const trimmedName = loginName.trim();
    if (!trimmedName) {
      setFormError('Informe seu nome de usuário.');
      return;
    }
    if (pin.trim().length < 4) {
      setFormError('Digite seu PIN de acesso.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithPin(trimmedName, pin.trim());
      setPin('');
      setLoginName('');
      showToast('success', 'Sessão iniciada');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível entrar.';
      const code =
        err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : null;
      setFormError(msg);
      setFormErrorCode(code);
      setPin('');
      showToast('error', code === 'PIN_EXPIRADO' || code === 'PIN_RESET_PENDENTE' ? 'PIN bloqueado' : 'Acesso negado', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-between overflow-hidden">
      {/* Background image with blur and dark overlay */}
      <div
        className="absolute inset-0 bg-cover bg-center blur-sm scale-105"
        style={{ backgroundImage: `url('/human-body-with-cells-blue-tones.jpg')` }}
      />
      <div className="absolute inset-0 bg-black/50" />

      <div className="relative z-10 h-1.5 w-full grid grid-cols-4">
        <div className="bg-amber-500" />
        <div className="bg-blue-600" />
        <div className="bg-rose-500" />
        <div className="bg-emerald-600" />
      </div>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-xl border border-slate-200/80 bg-white/95 backdrop-blur-md p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200/80 overflow-hidden p-0.5 shadow-none">
              <img
                src="/human-body-with-cells-blue-tones.jpg"
                alt="Laboratórios de Saúde"
                className="h-full w-full object-cover rounded-md"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-normal text-slate-500">
                Coordenação Acadêmica
              </p>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                Agendamento de Laboratórios de Saúde
              </h1>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 border-b border-slate-100 pb-2.5">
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
                  cadastrar colaboradores e usuários.
                </p>
              </div>

              <div>
                <label
                  htmlFor="setup-admin-name"
                  className="block text-[11px] font-semibold uppercase tracking-normal text-slate-700"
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
                  className="mt-1.5 w-full min-h-[40px] sm:min-h-[32px] sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="setup-admin-pin"
                    className="block text-[11px] font-semibold uppercase tracking-normal text-slate-700"
                  >
                    PIN de acesso
                  </label>
                  <input
                    id="setup-admin-pin"
                    type="password"
                    inputMode="numeric"
                    required
                    minLength={6}
                    maxLength={16}
                    autoComplete="new-password"
                    value={adminPin}
                    onChange={(e) => setAdminPin(e.target.value)}
                    placeholder="Mín. 6 dígitos"
                    className="mt-1.5 w-full min-h-[40px] sm:min-h-[32px] sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-admin-pin-confirm"
                    className="block text-[11px] font-semibold uppercase tracking-normal text-slate-700"
                  >
                    Confirmar PIN
                  </label>
                  <input
                    id="setup-admin-pin-confirm"
                    type="password"
                    inputMode="numeric"
                    required
                    minLength={6}
                    maxLength={16}
                    autoComplete="new-password"
                    value={adminPinConfirm}
                    onChange={(e) => setAdminPinConfirm(e.target.value)}
                    placeholder="Repita o PIN"
                    className="mt-1.5 w-full min-h-[40px] sm:min-h-[32px] sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-[#D9162A]">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-3 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#003B6D] focus:ring-offset-2 shadow-2xs"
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
                  htmlFor="login-username"
                  className="block text-[11px] font-semibold uppercase tracking-normal text-slate-700"
                >
                  Usuário
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={loginName}
                    onChange={(e) => {
                      setLoginName(e.target.value);
                      setFormError(null);
                      setFormErrorCode(null);
                    }}
                    placeholder="Digite seu nome de usuário"
                    className="w-full min-h-[40px] sm:min-h-[32px] sm:h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-pin-input"
                  className="block text-[11px] font-semibold uppercase tracking-normal text-slate-700"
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
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (formError) {
                        setFormError(null);
                        setFormErrorCode(null);
                      }
                    }}
                    placeholder="Digite seu PIN"
                    className="w-full min-h-[40px] sm:min-h-[32px] sm:h-9 rounded-lg border border-slate-300 bg-white pl-9 pr-2.5 font-mono text-xs tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              {formError && (
                formErrorCode === 'PIN_EXPIRADO' || formErrorCode === 'PIN_RESET_PENDENTE' ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        {formErrorCode === 'PIN_EXPIRADO' ? 'PIN Expirado' : 'Reset de PIN Pendente'}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{formError}</p>
                    </div>
                  </div>
                ) : (
                  <p role="alert" className="text-xs font-medium text-[#D9162A]">
                    {formError}
                  </p>
                )
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-3 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#003B6D] focus:ring-offset-2 shadow-2xs"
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

      <footer className="relative z-10 py-4 text-center text-xs text-white/90 drop-shadow">
        Sincronização direta com Supabase · Acesso protegido por RLS
      </footer>
    </div>
  );
}
