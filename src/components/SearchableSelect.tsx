import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, ChevronDown, Loader2, Plus, Search, Trash2, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  disabled?: boolean;
}

interface SearchableSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  variant?: 'default' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
  onCreateNew?: (value: string) => Promise<void> | void;
  createNewLabel?: string;
  onDeleteItem?: (value: string) => Promise<void> | void;
}

const normalizeText = (str: string) =>
  (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Selecione...',
  className = '',
  triggerClassName = '',
  variant = 'default',
  size = 'md',
  disabled = false,
  required = false,
  id,
  name,
  ariaLabel,
  onCreateNew,
  createNewLabel,
  onDeleteItem,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [creating, setCreating] = useState(false);
  const [pendingDeleteOption, setPendingDeleteOption] = useState<SelectOption | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ left: 0, width: 220, maxHeight: 240 });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const confirmDialogRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!query.trim()) return options;
    const q = normalizeText(query);
    return options.filter(
      (opt) =>
        normalizeText(opt.label).includes(q) ||
        (opt.sublabel && normalizeText(opt.sublabel).includes(q))
    );
  }, [options, query]);

  const trimmedQuery = query.trim();

  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery) return false;
    const normalizedQuery = normalizeText(trimmedQuery);
    return options.some(
      (opt) =>
        opt.value !== '' &&
        (normalizeText(opt.label.trim()) === normalizedQuery ||
          normalizeText(opt.value.trim()) === normalizedQuery)
    );
  }, [options, trimmedQuery]);

  const canCreateNew = Boolean(onCreateNew && trimmedQuery && !hasExactMatch);
  const createOptionIndex = canCreateNew ? filteredOptions.length : -1;
  const totalNavigableCount = filteredOptions.length + (canCreateNew ? 1 : 0);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    const spaceBelow = viewportHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;

    const minWidth = Math.max(rect.width, 220);
    const maxAllowedWidth = viewportWidth - 16;
    const width = Math.min(minWidth, maxAllowedWidth);
    const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));

    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    // Subtract search bar height (~52px) and potential create-new footer (~44px), capped at 260px
    const maxHeight = Math.max(120, Math.min(260, availableSpace - (onCreateNew ? 102 : 58)));

    if (openUpward) {
      setDropdownStyle({
        bottom: viewportHeight - rect.top + 6,
        left,
        width,
        maxHeight,
      });
    } else {
      setDropdownStyle({
        top: rect.bottom + 6,
        left,
        width,
        maxHeight,
      });
    }
  }, [onCreateNew]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleScrollOrResize = () => {
      updatePosition();
    };
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (pendingDeleteOption) return;
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target)) &&
        (!confirmDialogRef.current || !confirmDialogRef.current.contains(target))
      ) {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, pendingDeleteOption]);

  useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(-1);
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    } else {
      setQuery('');
      setHighlightedIndex(-1);
    }
  }, [isOpen]);

  const handleSelect = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleCreateNew = async () => {
    if (!canCreateNew || !onCreateNew || creating) return;
    const valueToCreate = trimmedQuery;
    setCreating(true);
    try {
      await onCreateNew(valueToCreate);
      onChange(valueToCreate);
      setIsOpen(false);
      setQuery('');
      triggerRef.current?.focus();
    } catch {
      // Caller is expected to show feedback on failure
    } finally {
      setCreating(false);
    }
  };

  const handleRequestDelete = (e: React.MouseEvent, opt: SelectOption) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onDeleteItem || !opt.value || deleting) return;
    setPendingDeleteOption(opt);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteOption || !onDeleteItem || deleting) return;
    const target = pendingDeleteOption;
    setDeleting(true);
    try {
      await onDeleteItem(target.value);
      if (value === target.value) {
        onChange('');
      }
      setPendingDeleteOption(null);
    } catch {
      // Caller displays toast/error feedback
      setPendingDeleteOption(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalNavigableCount === 0) return;
      setHighlightedIndex((prev) => {
        const next = prev + 1;
        return next >= totalNavigableCount ? 0 : next;
      });
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalNavigableCount === 0) return;
      setHighlightedIndex((prev) => {
        const next = prev - 1;
        return next < 0 ? Math.max(0, totalNavigableCount - 1) : next;
      });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (canCreateNew && highlightedIndex === createOptionIndex) {
        void handleCreateNew();
      } else if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        handleSelect(filteredOptions[highlightedIndex]);
      } else if (filteredOptions.length === 1 && !filteredOptions[0].disabled && !canCreateNew) {
        handleSelect(filteredOptions[0]);
      } else if (filteredOptions.length === 0 && canCreateNew) {
        void handleCreateNew();
      }
    }
  };

  const sizeClasses =
    size === 'sm'
      ? 'h-8 min-h-[32px] px-2.5 py-1 text-xs rounded-lg'
      : size === 'lg'
      ? 'min-h-[40px] sm:min-h-[36px] px-2.5 py-1.5 text-xs sm:text-sm rounded-lg'
      : 'min-h-[40px] sm:min-h-[32px] sm:h-8 px-2.5 py-1 text-xs rounded-lg';

  const variantClasses =
    variant === 'dark'
      ? `border-white/20 bg-[#003B6D] text-white hover:bg-white/10 focus:border-white/50 focus:ring-1 focus:ring-white/40 ${
          isOpen ? 'border-white/60 ring-1 ring-white/40 bg-[#002f56]' : ''
        }`
      : `border-slate-300 bg-white text-slate-800 shadow-2xs focus:border-[#1F4E79] focus:ring-1 focus:ring-[#1F4E79] ${
          isOpen ? 'border-[#1F4E79] ring-1 ring-[#1F4E79]' : ''
        }`;

  const displayLabel = selectedOption ? (
    selectedOption.label
  ) : value ? (
    value
  ) : (
    <span className={variant === 'dark' ? 'text-white/70' : 'text-slate-400'}>{placeholder}</span>
  );

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {required && (
        <input
          type="text"
          value={value}
          required={required}
          name={name}
          onChange={() => {}}
          tabIndex={-1}
          aria-hidden="true"
          className="absolute inset-0 opacity-0 pointer-events-none"
        />
      )}

      {/* Trigger Button */}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 border text-left font-medium transition-all focus:outline-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-slate-50 ${sizeClasses} ${variantClasses} ${triggerClassName}`}
      >
        <span className="truncate">{displayLabel}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform ${
            variant === 'dark' ? 'text-white/80' : 'text-slate-500'
          } ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Portaled Dropdown Popover */}
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            role="listbox"
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              top: dropdownStyle.top,
              bottom: dropdownStyle.bottom,
              left: dropdownStyle.left,
              width: dropdownStyle.width,
              zIndex: 9999,
            }}
            className="rounded-lg border border-[#B4C6E7] bg-white shadow-sm overflow-hidden text-xs"
          >
            {/* Search Input */}
            <div className="p-2 border-b border-[#B4C6E7] bg-[#F5F8FC]">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  placeholder="Digitar para filtrar..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#1F4E79] focus:outline-none shadow-2xs"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Options List */}
            <div
              style={{ maxHeight: dropdownStyle.maxHeight }}
              className="overflow-y-auto p-1 space-y-0.5"
            >
              {filteredOptions.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500">
                  Nenhum resultado encontrado
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  const canDelete = Boolean(onDeleteItem && opt.value && !opt.disabled);
                  return (
                    <div
                      key={`${opt.value}__${idx}`}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      className={`w-full flex items-center gap-1 rounded-lg transition-colors ${
                        isSelected
                          ? 'bg-[#1F4E79] text-white font-semibold'
                          : isHighlighted
                          ? 'bg-[#D9E2F3]/80 text-[#1F4E79]'
                          : 'text-slate-700 hover:bg-[#D9E2F3]/60 hover:text-[#1F4E79]'
                      } ${opt.disabled ? 'opacity-50' : ''}`}
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 text-left cursor-pointer ${
                          opt.disabled ? 'cursor-not-allowed' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{opt.label}</div>
                          {opt.sublabel && (
                            <div
                              className={`text-[10px] truncate ${
                                isSelected ? 'text-white/80' : 'text-slate-400'
                              }`}
                            >
                              {opt.sublabel}
                            </div>
                          )}
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => handleRequestDelete(e, opt)}
                          title={`Excluir "${opt.label}"`}
                          aria-label={`Excluir ${opt.label}`}
                          className={`mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer ${
                            isSelected
                              ? 'text-white/75 hover:bg-white/20 hover:text-white'
                              : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {canCreateNew && (
              <div className="border-t border-[#B4C6E7]/70 bg-[#F5F8FC]/60 p-1">
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  disabled={creating}
                  onMouseEnter={() => setHighlightedIndex(createOptionIndex)}
                  onClick={() => void handleCreateNew()}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                    highlightedIndex === createOptionIndex
                      ? 'bg-[#1F4E79] text-white'
                      : 'text-[#1F4E79] hover:bg-[#D9E2F3]/80'
                  }`}
                >
                  {creating ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {createNewLabel
                      ? `${createNewLabel.replace(/\.+$/, '')} "${trimmedQuery}"`
                      : `Cadastrar "${trimmedQuery}"`}
                  </span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Confirmation dialog for deleting an item from dropdown */}
      {pendingDeleteOption &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={confirmDialogRef}
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="searchable-select-delete-title"
            onMouseDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget && !deleting) {
                setPendingDeleteOption(null);
              }
            }}
          >
            <div className="w-full max-w-sm rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-2xs">
              <div className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3
                    id="searchable-select-delete-title"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Excluir item da lista?
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Tem certeza que deseja excluir{' '}
                    <span className="font-semibold text-slate-900">
                      &ldquo;{pendingDeleteOption.label}&rdquo;
                    </span>
                    ? Ele também será removido dos cadastros.
                  </p>
                </div>
              </div>
              <div className="mt-3.5 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setPendingDeleteOption(null)}
                  className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 rounded-lg bg-[#D9162A]/90 hover:bg-[#D9162A] px-2.5 text-[11px] sm:text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Excluir
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
