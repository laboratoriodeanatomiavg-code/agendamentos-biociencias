import React, { useState } from 'react';
import { Bug, FlaskConical, KeyRound, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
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
  const [runningWhoami, setRunningWhoami] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [whoamiModal, setWhoamiModal] = useState<{ title: string; role: string; uid: string; sub: string; raw: string } | null>(null);

  // Diagnóstico whoami: chama supabase.rpc('whoami') e exibe alert gigante e modal
  const runWhoamiDiagnostic = async (contextLabel = 'Manual') => {
    if (!supabase) {
      const msg = 'Supabase não está configurado no cliente.';
      alert(`[DIAGNÓSTICO WHOAMI - ${contextLabel}]\n\n${msg}`);
      setWhoamiModal({
        title: `Diagnóstico whoami (${contextLabel})`,
        role: '(não configurado)',
        uid: '(não configurado)',
        sub: '(não configurado)',
        raw: JSON.stringify({ error: msg }, null, 2),
      });
      return;
    }

    setRunningWhoami(true);
    try {
      const { data, error } = await supabase.rpc('whoami');

      if (error) {
        const errText = `Erro na chamada RPC:\nMensagem: ${error.message}\nCódigo: ${error.code || 'N/A'}\nDetalhes: ${error.details || 'Nenhum'}`;
        alert(`[DIAGNÓSTICO WHOAMI - ${contextLabel}]\n\n${errText}`);
        setWhoamiModal({
          title: `Diagnóstico whoami (${contextLabel}) - ERRO`,
          role: 'ERRO',
          uid: 'ERRO',
          sub: error.code || 'N/A',
          raw: JSON.stringify(error, null, 2),
        });
      } else {
        const obj = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
        const uid = obj.uid ?? obj.user_id ?? obj.id ?? obj.sub ?? '(não retornado)';
        const role = obj.role ?? obj.user_role ?? '(não retornado)';
        const sub = obj.sub ?? obj.subject ?? '(não retornado)';

        const giantText = `[DIAGNÓSTICO WHOAMI - ${contextLabel}]\n\n` +
          `• ROLE: ${String(role)}\n` +
          `• UID: ${String(uid)}\n` +
          `• SUB: ${String(sub)}\n\n` +
          `JSON completo:\n${JSON.stringify(data, null, 2)}`;

        alert(giantText);
        setWhoamiModal({
          title: `Diagnóstico whoami (${contextLabel})`,
          role: String(role),
          uid: String(uid),
          sub: String(sub),
          raw: JSON.stringify(data, null, 2),
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`[DIAGNÓSTICO WHOAMI - ${contextLabel}]\n\nExceção: ${msg}`);
      setWhoamiModal({
        title: `Diagnóstico whoami (${contextLabel}) - EXCEÇÃO`,
        role: 'EXCEÇÃO',
        uid: 'EXCEÇÃO',
        sub: '',
        raw: JSON.stringify({ exception: msg }, null, 2),
      });
    } finally {
      setRunningWhoami(false);
    }
  };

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
      await runWhoamiDiagnostic('Pós-setup administrador');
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
      // Após o login com sucesso, chama supabase.rpc('whoami')
      await runWhoamiDiagnostic('Pós-login com sucesso');
      setPin('');
      setLoginName('');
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
                    minLength={6}
                    maxLength={16}
                    autoComplete="new-password"
                    value={adminPin}
                    onChange={(e) => setAdminPin(e.target.value)}
                    placeholder="Mín. 6 dígitos"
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
                    minLength={6}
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
                  htmlFor="login-username"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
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
                    }}
                    placeholder="Digite seu nome de usuário"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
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
                disabled={submitting}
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

          {/* Botão de diagnóstico temporário (Debug whoami) */}
          <div className="mt-6 border-t border-dashed border-slate-200 pt-4 text-center">
            <button
              type="button"
              disabled={runningWhoami}
              onClick={() => void runWhoamiDiagnostic('Botão de Diagnóstico')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-mono text-slate-700 transition-colors disabled:opacity-50"
              title="Testar chamada RPC whoami no Supabase"
            >
              {runningWhoami ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
                  <span>Consultando whoami...</span>
                </>
              ) : (
                <>
                  <Bug className="h-3.5 w-3.5 text-amber-600" />
                  <span>Diagnóstico whoami (debug)</span>
                </>
              )}
            </button>
            <p className="mt-1 text-[11px] text-slate-400">
              Executa supabase.rpc('whoami') e exibe uid, role e sub
            </p>
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500">
        Sincronização direta com Supabase · Acesso protegido por RLS
      </footer>

      {whoamiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border-4 border-amber-500 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span>🔍</span> {whoamiModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setWhoamiModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 text-lg font-bold"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">Role Atribuído (Permissão)</p>
                <p className="mt-1 text-xl font-mono font-extrabold text-amber-950 break-all">{whoamiModal.role}</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">UID do Usuário (Identificador)</p>
                <p className="mt-1 text-sm font-mono font-bold text-slate-900 break-all">{whoamiModal.uid}</p>
              </div>
              {whoamiModal.sub && whoamiModal.sub !== '(não retornado)' && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <p className="text-[11px] font-semibold uppercase text-slate-400">Sub / Claims</p>
                  <p className="mt-0.5 text-xs font-mono text-slate-700 break-all">{whoamiModal.sub}</p>
                </div>
              )}
              <div className="rounded-lg bg-slate-900 p-3 text-white">
                <p className="text-[11px] font-semibold uppercase text-slate-400">Payload Completo (JSON)</p>
                <pre className="mt-1 max-h-36 overflow-auto text-[10px] font-mono text-amber-300">{whoamiModal.raw}</pre>
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`role: ${whoamiModal.role}\nuid: ${whoamiModal.uid}\nsub: ${whoamiModal.sub}\nraw: ${whoamiModal.raw}`);
                  alert('Dados copiados para a área de transferência!');
                }}
                className="flex-1 rounded-xl bg-slate-100 py-3 text-center text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                Copiar Tudo
              </button>
              <button
                type="button"
                onClick={() => setWhoamiModal(null)}
                className="flex-1 rounded-xl bg-slate-900 py-3 text-center text-xs font-bold text-white hover:bg-slate-800"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
