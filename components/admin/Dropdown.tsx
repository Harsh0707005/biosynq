'use client';

import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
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
    disabled?: boolean;
}

export default function Dropdown({
    value,
    onChange,
    options,
    placeholder = 'Select…',
    className = '',
    disabled = false,
}: DropdownProps) {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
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

    const menu =
        open &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
            <div
                ref={menuRef}
                className="fixed z-[200] bg-white border border-slate-200 rounded-xl shadow-lg overflow-y-auto py-0.5 max-h-[min(400px,80vh)]"
                style={{
                    top: menuPos.top,
                    left: menuPos.left,
                    minWidth: Math.max(menuPos.width, 160),
                }}
            >
                {options.map((opt) => (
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
                        <span className="flex-1">{opt.label}</span>
                        {opt.value === value && <Check size={13} className="text-teal-500 shrink-0" />}
                    </button>
                ))}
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
