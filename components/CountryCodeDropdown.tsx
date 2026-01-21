'use client';

import { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';

interface CountryCodeOption {
    value: string;
    label: string;
    flag?: string;
}

interface CountryCodeDropdownProps {
    value: string;
    onChange: (value: string) => void;
    options: CountryCodeOption[];
    disabled?: boolean;
}

export default function CountryCodeDropdown({ value, onChange, options, disabled = false }: CountryCodeDropdownProps) {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    const selectedOption = options.find(opt => opt.value === value) || options[0];

    return (
        <div className="relative shrink-0" ref={dropdownRef}>
            <button
                type="button"
                onClick={() => !disabled && setIsOpen(!isOpen)}
                disabled={disabled}
                className="w-full px-3 md:px-4 py-2.5 md:py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 transition flex items-center justify-between bg-white hover:border-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed min-w-[85px] md:min-w-[100px]"
            >
                <span className="font-medium text-slate-900 text-sm md:text-base">{selectedOption.label}</span>
                <ChevronDown 
                    size={16} 
                    className={`text-slate-500 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                />
            </button>

            {isOpen && (
                <div className="absolute z-10 w-full mt-1 bg-white border-2 border-slate-200 rounded-xl shadow-lg overflow-hidden max-h-48 overflow-y-auto">
                    {options.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            onClick={() => {
                                onChange(option.value);
                                setIsOpen(false);
                            }}
                            className={`w-full px-3 md:px-4 py-2.5 md:py-3 text-left hover:bg-cyan-50 transition text-sm md:text-base ${
                                value === option.value
                                    ? 'bg-cyan-50 text-cyan-900 font-semibold'
                                    : 'text-slate-900'
                            }`}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}


