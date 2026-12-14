import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './ToastProvider';

interface ChangePinModalProps {
  open: boolean;
  onClose: () => void;
  userName?: string;
  userRole?: string;
}

export function ChangePinModal({ open, onClose, userName, userRole }: ChangePinModalProps) {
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

      // Focus no primeiro campo
      setTimeout(() => {
        currentPinInputRef.current?.focus();
      }, 100);
    }
  }, [open]);

  // Tecla ESC para fechar
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanCurrent = currentPin.trim();
    const cleanNew = newPin.trim();
    const cleanConfirm = confirmNewPin.trim();

    if (!cleanCurrent) {
      setErrorMessage('Por favor, informe seu PIN atual.');
      return;
    }

    if (!cleanNew) {
      setErrorMessage('Por favor, informe o novo PIN.');
      return;
    }

    if (cleanNew.length < 6 || cleanNew.length > 16) {
      setErrorMessage('O novo PIN deve ter entre 6 e 16 caracteres.');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setErrorMessage('A confirmação do novo PIN não confere.');
      return;
    }

    if (cleanCurrent === cleanNew) {
      setErrorMessage('O novo PIN deve ser diferente do PIN atual.');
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

      const res = await fetch('/api/change-pin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPin: cleanCurrent,
          newPin: cleanNew,
          confirmNewPin: cleanConfirm,
        }),
      });

      const data = (await res.json()) as { success?: boolean; message?: string; error?: string };

      if (!res.ok) {
        const message = data.error || 'Não foi possível alterar seu PIN.';
        setErrorMessage(message);
        showToast('error', 'Falha ao alterar PIN', message);
        return;
      }

      // Sucesso
      setSuccessMessage('PIN alterado com sucesso!');
      showToast('success', 'PIN alterado com sucesso', 'Utilize o novo PIN no seu próximo acesso.');

      setTimeout(() => {
        onClose();
      }, 1200);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-pin-modal-title"
        className="relative w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 text-slate-800 transition-all scale-100"
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#003B6D]/10 text-[#003B6D]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 id="change-pin-modal-title" className="text-base font-bold text-slate-900">
                Alterar meu PIN
              </h2>
              <p className="text-xs text-slate-500">
                {userName ? `Usuário: ${userName}` : 'Atualize seu PIN de acesso'}
                {userRole ? ` (${userRole})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Fechar"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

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

        {/* Formulário */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Campo 1: PIN Atual */}
          <div>
            <label
              htmlFor="current-pin-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              PIN Atual <span className="text-rose-500">*</span>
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
                placeholder="Digite seu PIN atual"
                disabled={loading || Boolean(successMessage)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 pr-10 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#003B6D] focus:ring-2 focus:ring-[#003B6D]/20 focus:outline-none transition-all disabled:bg-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowCurrentPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors"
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
              <span className="text-[11px] text-slate-400">mín. 6 caracteres</span>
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
                placeholder="Digite o novo PIN (6 a 16 dígitos)"
                disabled={loading || Boolean(successMessage)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 pr-10 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#003B6D] focus:ring-2 focus:ring-[#003B6D]/20 focus:outline-none transition-all disabled:bg-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowNewPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors"
                title={showNewPin ? 'Ocultar PIN' : 'Visualizar PIN'}
              >
                {showNewPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {newPin && newPin.length < 6 && (
              <p className="mt-1 text-[11px] text-amber-600 font-medium">
                O PIN precisa ter no mínimo 6 dígitos ou caracteres.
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
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 pr-10 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#003B6D] focus:ring-2 focus:ring-[#003B6D]/20 focus:outline-none transition-all disabled:bg-slate-100"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowConfirmPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors"
                title={showConfirmPin ? 'Ocultar PIN' : 'Visualizar PIN'}
              >
                {showConfirmPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {confirmNewPin && newPin !== confirmNewPin && (
              <p className="mt-1 text-[11px] text-rose-600 font-medium">
                Os valores informados para o novo PIN não conferem.
              </p>
            )}
            {confirmNewPin && newPin === confirmNewPin && newPin.length >= 6 && (
              <p className="mt-1 text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" />
                Confirmação idêntica ao novo PIN.
              </p>
            )}
          </div>

          {/* Dica de segurança */}
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 text-[11px] text-slate-500 flex items-start gap-2">
            <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Seu PIN é criptografado com bcrypt no banco de dados e só você tem acesso a ele.
            </span>
          </div>

          {/* Botões de Ação */}
          <div className="mt-6 flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !isFormValid || Boolean(successMessage)}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#003B6D] text-xs font-bold text-white hover:bg-[#002f56] active:scale-[0.98] shadow-sm transition-all disabled:opacity-50 disabled:pointer-events-none"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Salvar novo PIN</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
