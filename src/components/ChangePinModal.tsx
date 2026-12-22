import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './ToastProvider';

interface ChangePinModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onCancelLogout?: () => void;
  userName?: string;
  userRole?: string;
  isForced?: boolean;
}

export function ChangePinModal({
  open,
  onClose,
  onSuccess,
  onCancelLogout,
  userName,
  userRole,
  isForced = false,
}: ChangePinModalProps) {
  const { showToast } = useToast();

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');

  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const currentPinInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      setShowCurrentPin(false);
      setShowNewPin(false);
      setShowConfirmPin(false);
      setErrorMessage(null);
      setSuccessMessage(null);
      setLoading(false);

      // Focus automático no primeiro campo
      setTimeout(() => {
        currentPinInputRef.current?.focus();
      }, 100);
    }
  }, [open]);

  // Tecla ESC para fechar quando não for forçado
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        if (isForced) {
          if (onCancelLogout) onCancelLogout();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, isForced, onClose, onCancelLogout]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanCurrent = currentPin.trim();
    const cleanNew = newPin.trim();
    const cleanConfirm = confirmNewPin.trim();

    // Validações no frontend
    if (!cleanCurrent) {
      setErrorMessage('Por favor, informe seu PIN atual.');
      return;
    }

    if (!cleanNew) {
      setErrorMessage('Por favor, informe o novo PIN.');
      return;
    }

    if (cleanNew.length < 6 || cleanNew.length > 16) {
      setErrorMessage('O novo PIN deve ter pelo menos 6 dígitos (máximo 16).');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setErrorMessage('Os dois novos PINs devem coincidir.');
      return;
    }

    if (cleanCurrent === cleanNew) {
      setErrorMessage('O novo PIN não pode ser igual ao PIN atual.');
      return;
    }

    if (!supabase) {
      setErrorMessage('Erro de conexão com o Supabase.');
      return;
    }

    setLoading(true);

    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      if (sessionErr || !token) {
        throw new Error('Sessão expirada ou não encontrada. Por favor, entre novamente no sistema.');
      }

      // Ao clicar em 'Salvar', chamar a rota api/change-pin.ts com o token do utilizador
      const res = await fetch('/api/change-pin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pinAtual: cleanCurrent,
          novoPin: cleanNew,
          confirmarPin: cleanConfirm,
          currentPin: cleanCurrent,
          newPin: cleanNew,
          confirmNewPin: cleanConfirm,
        }),
      });

      const data = (await res.json()) as { success?: boolean; message?: string; error?: string };

      if (!res.ok) {
        // Se der erro, mostrar a mensagem de erro (ex: 'PIN atual incorreto')
        const message = data.error || 'Não foi possível alterar seu PIN.';
        setErrorMessage(message);
        showToast('error', 'Falha ao alterar PIN', message);
        return;
      }

      // Se a resposta for sucesso, mostrar um toast 'PIN alterado com sucesso' e fechar o modal
      const successText = data.message || 'PIN alterado com sucesso';
      setSuccessMessage(successText);
      showToast('success', 'PIN alterado com sucesso', 'Seu novo PIN já está ativo.');

      if (onSuccess) {
        onSuccess();
      }

      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro inesperado ao alterar PIN.';
      setErrorMessage(msg);
      showToast('error', 'Erro', msg);
    } finally {
      setLoading(false);
    }
  };

  const isFormValid =
    currentPin.trim().length > 0 &&
    newPin.trim().length >= 6 &&
    confirmNewPin.trim().length >= 6 &&
    newPin.trim() === confirmNewPin.trim() &&
    currentPin.trim() !== newPin.trim();

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200 ${
        isForced ? 'z-[9999]' : ''
      }`}
      onClick={(e) => {
        if (!isForced && !loading && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-pin-modal-title"
        className="relative w-full max-w-md rounded-xl bg-white p-3.5 sm:p-4 shadow-2xs border border-slate-200/80 text-slate-800 transition-all scale-100"
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                isForced ? 'bg-amber-100 text-amber-700' : 'bg-[#003B6D]/10 text-[#003B6D]'
              }`}
            >
              {isForced ? <ShieldAlert className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
            </div>
            <div>
              <h2 id="change-pin-modal-title" className="text-sm sm:text-base font-semibold text-slate-900">
                {isForced ? 'Redefinição de PIN Obrigatória' : 'Alterar meu PIN'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {userName ? `Usuário: ${userName}` : 'Segurança de acesso'}
                {userRole ? ` (${userRole})` : ''}
              </p>
            </div>
          </div>
          {isForced ? (
            onCancelLogout && (
              <button
                type="button"
                onClick={onCancelLogout}
                disabled={loading}
                title="Sair da conta"
                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors disabled:opacity-50"
              >
                <LogOut className="h-5 w-5" />
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="Fechar"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Banner especial para fluxo de primeiro acesso com PIN temporário */}
        {isForced && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <p className="font-bold flex items-center gap-1.5 text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              PIN Temporário Detectado
            </p>
            <p className="mt-1 leading-relaxed">
              Você realizou login com o PIN temporário gerado pelo administrador. Por segurança, é
              obrigatório definir um novo PIN pessoal antes de entrar no sistema.
            </p>
          </div>
        )}

        {/* Feedback visual de erro ou sucesso */}
        {errorMessage && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 animate-in fade-in duration-150">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <div className="font-medium leading-relaxed">{errorMessage}</div>
          </div>
        )}

        {successMessage && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 animate-in fade-in duration-150">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <div className="font-semibold">{successMessage}</div>
          </div>
        )}

        {/* Formulário com os 3 campos requeridos */}
        <form onSubmit={handleSubmit} className="mt-3 space-y-2.5">
          {/* Campo 1: PIN Atual */}
          <div>
            <label
              htmlFor="current-pin-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {isForced ? 'PIN Temporário Atual' : 'PIN Atual'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                ref={currentPinInputRef}
                id="current-pin-input"
                type={showCurrentPin ? 'text' : 'password'}
                inputMode="numeric"
                required
                autoComplete="current-password"
                value={currentPin}
                onChange={(e) => {
                  setCurrentPin(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={isForced ? 'Digite o PIN temporário que você usou' : 'Digite seu PIN atual'}
                disabled={loading || Boolean(successMessage)}
                className="w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 pr-9 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#003B6D] focus:ring-2 focus:ring-[#003B6D]/20 focus:outline-none transition-all disabled:bg-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowCurrentPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                title={showCurrentPin ? 'Ocultar PIN' : 'Visualizar PIN'}
              >
                {showCurrentPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Campo 2: Novo PIN */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="new-pin-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Novo PIN <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-400">mín. 6 dígitos</span>
            </div>
            <div className="relative">
              <input
                id="new-pin-input"
                type={showNewPin ? 'text' : 'password'}
                inputMode="numeric"
                required
                minLength={6}
                maxLength={16}
                autoComplete="new-password"
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Digite o novo PIN (mínimo 6 dígitos)"
                disabled={loading || Boolean(successMessage)}
                className="w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 pr-9 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#003B6D] focus:ring-2 focus:ring-[#003B6D]/20 focus:outline-none transition-all disabled:bg-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowNewPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                title={showNewPin ? 'Ocultar PIN' : 'Visualizar PIN'}
              >
                {showNewPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {newPin && newPin.length < 6 && (
              <p className="mt-1 text-[11px] text-amber-600 font-medium">
                O PIN precisa ter pelo menos 6 dígitos.
              </p>
            )}
          </div>

          {/* Campo 3: Confirmar Novo PIN */}
          <div>
            <label
              htmlFor="confirm-new-pin-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Confirmar Novo PIN <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                id="confirm-new-pin-input"
                type={showConfirmPin ? 'text' : 'password'}
                inputMode="numeric"
                required
                minLength={6}
                maxLength={16}
                autoComplete="new-password"
                value={confirmNewPin}
                onChange={(e) => {
                  setConfirmNewPin(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Repita o novo PIN"
                disabled={loading || Boolean(successMessage)}
                className="w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 pr-9 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#003B6D] focus:ring-2 focus:ring-[#003B6D]/20 focus:outline-none transition-all disabled:bg-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowConfirmPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                title={showConfirmPin ? 'Ocultar PIN' : 'Visualizar PIN'}
              >
                {showConfirmPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {confirmNewPin && newPin !== confirmNewPin && (
              <p className="mt-1 text-[11px] text-rose-600 font-medium">
                Os dois novos PINs devem coincidir.
              </p>
            )}
            {confirmNewPin && newPin === confirmNewPin && newPin.length >= 6 && (
              <p className="mt-1 text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" />
                Os novos PINs conferem perfeitamente.
              </p>
            )}
          </div>

          {/* Dica de segurança */}
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-2 text-[11px] text-slate-500 flex items-start gap-1.5">
            <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Seu PIN é criptografado com bcrypt no banco de dados e terá validade renovada por 90
              dias.
            </span>
          </div>

          {/* Botões de Ação */}
          <div className="mt-3 flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
            {isForced ? (
              onCancelLogout && (
                <button
                  type="button"
                  onClick={onCancelLogout}
                  disabled={loading}
                  className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sair da conta</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={loading || !isFormValid || Boolean(successMessage)}
              className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#003B6D]/90 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#003B6D] active:scale-[0.98] shadow-2xs transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Salvar</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
