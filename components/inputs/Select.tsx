'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

export default function Select({
  value,
  onChange,
  options,
  placeholder = 'Select',
  className = '',
  buttonClassName = '',
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`px-4 py-3 border-2 border-slate-200 rounded-xl bg-white text-left flex items-center justify-between gap-4 hover:border-teal-300 focus:outline-none focus:border-teal-500 transition ${buttonClassName}`}
      >
        <span className="text-slate-900 font-medium text-sm md:text-base truncate">
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={18}
          className={`text-slate-500 transition-transform shrink-0 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div className="absolute z-20 mt-2 w-full bg-white border-2 border-slate-200 rounded-xl shadow-lg overflow-hidden">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`w-full text-left px-4 py-2.5 text-sm md:text-base hover:bg-teal-50 ${
                value === opt.value ? 'bg-teal-50 text-teal-900 font-semibold' : 'text-slate-900'
              }`}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

