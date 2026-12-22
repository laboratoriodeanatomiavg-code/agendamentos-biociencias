import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Info,
  RefreshCw,
  Smartphone,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useToast } from './ToastProvider';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface PWAContextValue {
  needRefresh: boolean;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  clearPrompt: () => void;
  openInstallGuide: () => void;
  promptInstall: () => Promise<boolean>;
}

const PWAContext = createContext<PWAContextValue | null>(null);

export function usePWA() {
  return useContext(PWAContext);
}

export function PWAProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(swUrl, registration) {
      console.log('[PWA] Service Worker registrado:', swUrl);
      if (!registration) return;

      registration.update().catch(() => {});

      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        if (!installingWorker) return;

        installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'activated') {
            console.log(
              '[PWA] Service Worker atualizado e ativado com sucesso (cache uninove-labsaude-v6).'
            );
          }
        });
      });

      const intervalId = window.setInterval(() => {
        registration.update().catch(() => {});
      }, 60 * 60 * 1000);

      window.addEventListener(
        'beforeunload',
        () => {
          window.clearInterval(intervalId);
        },
        { once: true }
      );
    },
    onNeedRefresh() {
      console.log('[PWA] Nova versão do Service Worker detectada; preparando atualização...');
    },
    onOfflineReady() {
      console.log('[PWA] Aplicativo pronto para funcionar offline.');
    },
  });

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const handleControllerChange = () => {
        console.log('[PWA] Service Worker atualizado! Nova versão ativa (uninove-labsaude-v6).');
        showToast(
          'success',
          'Aplicativo atualizado',
          'Service Worker e novos ícones oficiais ativos.'
        );
      };

      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
      return () => {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      };
    }
  }, [showToast]);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowGuideModal(false);
      showToast('success', 'App Instalado!', 'LabSaúde foi instalado com sucesso na sua tela inicial.');
    };

    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [showToast]);

  const promptInstall = async (): Promise<boolean> => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
          setShowGuideModal(false);
          return true;
        }
      } catch (err) {
        console.warn('[PWA] Erro ao chamar prompt de instalação:', err);
      }
    }
    setShowGuideModal(true);
    return false;
  };

  return (
    <PWAContext.Provider
      value={{
        needRefresh,
        updateServiceWorker,
        deferredPrompt,
        isInstalled,
        isIOS,
        clearPrompt: () => setDeferredPrompt(null),
        openInstallGuide: () => setShowGuideModal(true),
        promptInstall,
      }}
    >
      {children}
      {showGuideModal && (
        <PWAInstallGuideModal
          isIOS={isIOS}
          hasPrompt={!!deferredPrompt}
          onInstall={promptInstall}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </PWAContext.Provider>
  );
}

export function PWAInstallButton() {
  const ctx = useContext(PWAContext);
  if (!ctx) return null;

  const { needRefresh, updateServiceWorker, isInstalled, promptInstall } = ctx;

  if (needRefresh) {
    return (
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] sm:text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0 transition-colors shadow-none"
        title="Atualizar para a versão mais recente do aplicativo"
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        Atualizar app
      </button>
    );
  }

  if (isInstalled) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 transition-colors shadow-none"
      title="Instalar LabSaúde como aplicativo oficial no celular"
    >
      <Download className="h-3.5 w-3.5" />
      <span className="hidden xs:inline">Instalar App</span>
      <span className="xs:hidden">App</span>
    </button>
  );
}

export function PWAInstallGuideModal({
  isIOS,
  hasPrompt,
  onInstall,
  onClose,
}: {
  isIOS: boolean;
  hasPrompt: boolean;
  onInstall: () => Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4 text-slate-900 shadow-2xs overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Botão de Fechar */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar guia de instalação"
          className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Cabeçalho com Ícone Oficial */}
        <div className="flex items-center gap-3 pr-7">
          <div className="relative shrink-0">
            <img
              src="/pwa-192x192.png"
              alt="Ícone Oficial LabSaúde"
              className="h-12 w-12 rounded-lg shadow-none border border-slate-200 object-cover"
            />
            <span className="absolute -bottom-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-emerald-600 text-white">
              <CheckCircle2 className="h-3 w-3" />
            </span>
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#003B6D]">
              <Smartphone className="h-3 w-3" /> Aplicativo Oficial (WebAPK)
            </span>
            <h3 id="pwa-guide-title" className="text-sm sm:text-base font-semibold text-slate-900 mt-0.5">
              Instalar LabSaúde no Celular
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500">Sem o ícone/selinho do Chrome sobreposto</p>
          </div>
        </div>

        {/* Explicação da Solução */}
        <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/70 p-2.5 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-start gap-2">
            <Info className="h-3.5 w-3.5 text-[#003B6D] shrink-0 mt-0.5" />
            <p>
              Agora o sistema conta com os <strong>ícones oficiais em alta resolução (PNG)</strong> e suporte completo a instalação como aplicativo independente.
            </p>
          </div>
        </div>

        {/* Passo a Passo */}
        <div className="mt-2.5 space-y-2 text-xs">
          {/* Passo 1: Remover antigo se existir */}
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
            <Trash2 className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-950">1. Excluir o atalho antigo da tela inicial:</p>
              <p className="text-amber-900/90 mt-0.5">
                Se você já tinha o ícone antigo com o selo do Chrome, pressione e segure o ícone na sua tela inicial e toque em <strong>Remover</strong> ou <strong>Desinstalar</strong>.
              </p>
            </div>
          </div>

          {/* Passo 2: Instalação */}
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
            <p className="font-semibold text-slate-900 mb-1">2. Como instalar o app oficial limpo:</p>
            {isIOS ? (
              <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
                <li>
                  No <strong>Safari</strong> do iPhone, toque no botão <strong>Compartilhar</strong> (quadrado com seta).
                </li>
                <li>
                  Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.
                </li>
                <li>Toque em <strong>Adicionar</strong> no canto superior direito.</li>
              </ol>
            ) : (
              <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
                <li>
                  Toque no botão azul <strong>&quot;Instalar Agora&quot;</strong> logo abaixo.
                </li>
                <li>
                  Ou, no Chrome, toque no menu de <strong>3 pontinhos (⋮)</strong> no topo direito e escolha <strong>&quot;Instalar aplicativo&quot;</strong>.
                </li>
                <li>
                  Confirme a instalação. O Android criará o app próprio com o ícone limpo e tela cheia!
                </li>
              </ol>
            )}
          </div>
        </div>

        {/* Ações */}
        <div className="mt-3.5 flex items-center gap-1.5">
          {hasPrompt ? (
            <button
              type="button"
              onClick={() => void onInstall()}
              className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white shadow-none hover:bg-[#003B6D] active:scale-[0.99] transition-all"
            >
              <Download className="h-3.5 w-3.5" />
              Instalar Agora
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 px-2.5 text-[11px] sm:text-xs font-semibold text-white shadow-none hover:bg-[#003B6D] active:scale-[0.99] transition-all"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Entendi, vou instalar
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

export function OfflineBanner() {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="alert"
      className="no-print bg-amber-100 border-b border-amber-300 px-4 py-2 text-center text-xs font-semibold text-amber-950 flex items-center justify-center gap-2"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      Sem conexão com a internet. Exibindo interface em cache; alterações serão bloqueadas até
      reconectar.
    </div>
  );
}
