import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';

interface SplashScreenProps {
  onEnter: () => void;
}

export function SplashScreen({ onEnter }: SplashScreenProps) {
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowPrompt(true);
    }, 2000);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      onClick={onEnter}
      className="relative min-h-screen min-h-[100dvh] w-full flex flex-col items-center justify-between p-6 sm:p-10 bg-cover bg-center cursor-pointer select-none overflow-hidden"
      style={{ backgroundImage: `url('/human-body-with-cells-blue-tones.jpg')` }}
    >
      {/* Dark overlay for contrast */}
      <div className="absolute inset-0 bg-black/60" />

      {/* Top Header info */}
      <div className="relative z-10 w-full max-w-4xl flex items-center justify-between pt-2">
        <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/20 text-white text-xs font-medium">
          <Sparkles className="h-3.5 w-3.5 text-blue-400" />
          <span>Sistema Acadêmico</span>
        </div>
        <span className="text-xs text-white/70 font-mono">UNINOVE</span>
      </div>

      {/* Center Logo, Title and Subtitle */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center my-auto px-4">
        {/* Circular Logo with subtle slow spin halo + gentle pulse */}
        <div className="relative mb-8 flex h-36 w-36 sm:h-44 sm:w-44 items-center justify-center">
          <div
            aria-hidden="true"
            className="animate-splash-spin-slow absolute inset-0 rounded-full border-2 border-dashed border-sky-300/45"
          />
          <div className="animate-splash-pulse-slow relative h-32 w-32 sm:h-40 sm:w-40 rounded-full bg-white/10 backdrop-blur-md border border-white/25 p-2 shadow-sm flex items-center justify-center overflow-hidden">
            <img
              src="/human-body-with-cells-blue-tones.jpg"
              alt="LABORATÓRIOS DE SAÚDE"
              className="h-full w-full object-cover rounded-full"
            />
          </div>
        </div>

        <h1 className="animate-splash-fade-in text-3xl sm:text-5xl md:text-6xl font-bold text-white tracking-normal uppercase drop-shadow-sm">
          LABORATÓRIOS DE SAÚDE
        </h1>
        <p className="animate-splash-fade-in-delayed mt-2 text-lg sm:text-2xl font-light text-white/90 tracking-widest uppercase drop-shadow-sm">
          UNINOVE
        </p>
      </div>

      {/* Bottom Touch Prompt appearing after 2 seconds */}
      <div className="relative z-10 pb-8 min-h-[76px] flex flex-col items-center justify-center">
        {showPrompt && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEnter();
            }}
            className="animate-splash-fade-in inline-flex items-center gap-2 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/30 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all"
          >
            <span className="animate-pulse">Toque para entrar</span>
          </button>
        )}
      </div>
    </div>
  );
}
