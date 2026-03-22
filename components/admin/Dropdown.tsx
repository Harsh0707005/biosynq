'use client';

import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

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
}

export default function Dropdown({ value, onChange, options, placeholder = 'Select…', className = '' }: DropdownProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function onClickOutside(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        }
        document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, []);

    const selected = options.find((o) => o.value === value);

    return (
        <div ref={ref} className={`relative ${className}`}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex items-center gap-2 w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 hover:border-slate-300 focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 transition-colors"
            >
                <span className="flex-1 text-left truncate">
                    {selected ? selected.label : <span className="text-slate-400">{placeholder}</span>}
                </span>
                <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {open && (
                <div className="absolute z-50 mt-1 w-full min-w-[160px] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                    {options.map((opt) => (
                        <button
                            key={opt.value}
                            type="button"
                            onClick={() => { onChange(opt.value); setOpen(false); }}
                            className={`flex items-center gap-2 w-full px-3 py-2 text-sm text-left hover:bg-slate-50 transition-colors ${
                                opt.value === value ? 'text-teal-700 bg-teal-50/50' : 'text-slate-700'
                            }`}
                        >
                            <span className="flex-1">{opt.label}</span>
                            {opt.value === value && <Check size={13} className="text-teal-500 shrink-0" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
