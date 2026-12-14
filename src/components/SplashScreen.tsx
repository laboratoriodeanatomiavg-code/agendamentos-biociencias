import React from 'react';
import { Sparkles } from 'lucide-react';

interface SplashScreenProps {
  onEnter: () => void;
}

export function SplashScreen({ onEnter }: SplashScreenProps) {
  return (
    <div
      onClick={onEnter}
      className="relative min-h-screen w-full flex flex-col items-center justify-between p-6 sm:p-10 bg-cover bg-center cursor-pointer select-none overflow-hidden"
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

      {/* Center Title and Subtitle */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center my-auto px-4">
        <div className="mb-6 h-20 w-20 sm:h-24 sm:w-24 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-2 shadow-2xl flex items-center justify-center">
          <img
            src="/human-body-with-cells-blue-tones.jpg"
            alt="Laboratórios de Saúde"
            className="h-full w-full object-cover rounded-xl"
          />
        </div>
        <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight drop-shadow-md">
          Laboratórios de Saúde
        </h1>
        <p className="mt-3 text-xl sm:text-2xl font-light text-white/90 tracking-widest uppercase drop-shadow">
          UNINOVE
        </p>
      </div>

      {/* Bottom Pulsing Touch Prompt */}
      <div className="relative z-10 pb-8 flex flex-col items-center">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnter();
          }}
          className="animate-pulse inline-flex items-center gap-2 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/30 px-6 py-3 text-sm sm:text-base font-semibold text-white shadow-xl transition-all"
        >
          <span>Toque para entrar</span>
        </button>
      </div>
    </div>
  );
}
