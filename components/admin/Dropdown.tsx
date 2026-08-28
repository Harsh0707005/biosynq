'use client';

import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search } from 'lucide-react';

export interface DropdownOption {
    value: string;
    label: string;
}

interface DropdownProps {
    value: string;
    onChange: (value: string) => void;
    options: DropdownOption[];
    placeholder?: string;
    className?: string;
    disabled?: boolean;
    /** When true, shows a filter input and filters options by label as you type. */
    searchable?: boolean;
    searchPlaceholder?: string;
}

export default function Dropdown({
    value,
    onChange,
    options,
    placeholder = 'Select…',
    className = '',
    disabled = false,
    searchable = false,
    searchPlaceholder = 'Search…',
}: DropdownProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const [menuPos, setMenuPos] = useState({ top: 0, left: 0, width: 0 });

    const updatePosition = () => {
        const el = triggerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        setMenuPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    };

    useLayoutEffect(() => {
        if (!open || disabled) return;
        updatePosition();
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [open, disabled]);

    useEffect(() => {
        if (!open) {
            setQuery('');
            return;
        }
        if (searchable) {
            // Focus after portal mounts
            const t = window.setTimeout(() => searchRef.current?.focus(), 0);
            return () => window.clearTimeout(t);
        }
    }, [open, searchable]);

    useEffect(() => {
        if (!open) return;
        function onClickOutside(e: MouseEvent) {
            const t = e.target as Node;
            if (triggerRef.current?.contains(t)) return;
            if (menuRef.current?.contains(t)) return;
            setOpen(false);
        }
        document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, [open]);

    useEffect(() => {
        if (disabled) setOpen(false);
    }, [disabled]);

    const selected = options.find((o) => o.value === value);

    const filteredOptions = useMemo(() => {
        if (!searchable || !query.trim()) return options;
        const q = query.trim().toLowerCase();
        return options.filter((o) => o.label.toLowerCase().includes(q));
    }, [options, query, searchable]);

    const menu =
        open &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
            <div
                ref={menuRef}
                className="fixed z-[200] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[min(400px,80vh)]"
                style={{
                    top: menuPos.top,
                    left: menuPos.left,
                    minWidth: Math.max(menuPos.width, 160),
                }}
            >
                {searchable && (
                    <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-2 py-1.5">
                        <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-100">
                            <Search size={13} className="text-slate-400 shrink-0" />
                            <input
                                ref={searchRef}
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setOpen(false);
                                    }
                                    if (e.key === 'Enter' && filteredOptions.length === 1) {
                                        e.preventDefault();
                                        onChange(filteredOptions[0].value);
                                        setOpen(false);
                                    }
                                }}
                                placeholder={searchPlaceholder}
                                className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 outline-none"
                                aria-label={searchPlaceholder}
                            />
                        </div>
                    </div>
                )}
                <div className="overflow-y-auto py-0.5 flex-1 min-h-0">
                    {filteredOptions.length === 0 ? (
                        <div className="px-3 py-2.5 text-sm text-slate-400">No matches</div>
                    ) : (
                        filteredOptions.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => {
                                    onChange(opt.value);
                                    setOpen(false);
                                }}
                                className={`flex items-center gap-2 w-full px-3 py-2 text-sm text-left hover:bg-slate-50 transition-colors ${
                                    opt.value === value ? 'text-teal-700 bg-teal-50/50' : 'text-slate-700'
                                }`}
                            >
                                <span className="flex-1 truncate">{opt.label}</span>
                                {opt.value === value && <Check size={13} className="text-teal-500 shrink-0" />}
                            </button>
                        ))
                    )}
                </div>
            </div>,
            document.body,
        );

    return (
        <div className={`relative ${className}`}>
            <button
                ref={triggerRef}
                type="button"
                disabled={disabled}
                onClick={() => !disabled && setOpen((v) => !v)}
                className="flex items-center gap-2 w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 hover:border-slate-300 focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-slate-200"
            >
                <span className="flex-1 text-left truncate">
                    {selected ? selected.label : <span className="text-slate-400">{placeholder}</span>}
                </span>
                <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {menu}
        </div>
    );
}
