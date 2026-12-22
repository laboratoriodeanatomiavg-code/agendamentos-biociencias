import React from 'react';
import { Search, X } from 'lucide-react';

interface ListSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export function ListSearchBar({
  value,
  onChange,
  placeholder = 'Pesquisar...',
  ariaLabel,
  className = '',
}: ListSearchBarProps) {
  return (
    <div className={`relative w-full ${className}`}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className={`min-h-[40px] sm:min-h-[32px] sm:h-8 w-full rounded-lg border border-slate-200/80 bg-white pl-8 ${
          value ? 'pr-8' : 'pr-2.5'
        } text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-slate-900 focus:outline-none`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Limpar pesquisa"
          title="Limpar pesquisa"
          className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
