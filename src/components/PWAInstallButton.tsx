import React, { createContext, useContext, useEffect, useState } from 'react';
import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useToast } from './ToastProvider';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PWAContextValue {
  needRefresh: boolean;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  clearPrompt: () => void;
}

const PWAContext = createContext<PWAContextValue | null>(null);

export function PWAProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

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
              '[PWA] Service Worker atualizado e ativado com sucesso (cache uninove-labsaude-v5).'
            );
          }
        });
      });

      const intervalId = window.setInterval(() => {
        registration.update().catch(() => {});
      }, 60 * 60 * 1000);

      // Limpeza caso o window desmonte (raro, mas seguro)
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
        console.log('[PWA] Service Worker atualizado! Nova versão ativa (uninove-labsaude-v5).');
        showToast(
          'success',
          'Aplicativo atualizado',
          'Service Worker e ícones atualizados para a versão mais recente.'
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
    };

    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  return (
    <PWAContext.Provider
      value={{
        needRefresh,
        updateServiceWorker,
        deferredPrompt,
        isInstalled,
        isIOS,
        clearPrompt: () => setDeferredPrompt(null),
      }}
    >
      {children}
    </PWAContext.Provider>
  );
}

export function PWAInstallButton() {
  const ctx = useContext(PWAContext);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  if (!ctx) return null;

  const { needRefresh, updateServiceWorker, deferredPrompt, isInstalled, isIOS, clearPrompt } = ctx;

  if (needRefresh) {
    return (
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Atualizar app
      </button>
    );
  }

  if (isInstalled) return null;

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={async () => {
          await deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          if (choice.outcome === 'accepted') {
            clearPrompt();
          }
        }}
        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        Instalar App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Instalar App
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 text-slate-900 shadow-xl">
              <h3 className="text-base font-bold text-slate-900">Instalar no iPhone / iPad</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                1. Toque no botão <strong>Compartilhar</strong> na barra do Safari.
                <br />
                2. Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#003B6D] py-2 text-sm font-semibold text-white hover:bg-[#002d54]"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
