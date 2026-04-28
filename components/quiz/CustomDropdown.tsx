'use client';

import { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';

interface CustomDropdownProps {
    value: 'cm' | 'inch' | 'ft_in';
    onChange: (value: 'cm' | 'inch' | 'ft_in') => void;
    options: { value: 'cm' | 'inch' | 'ft_in'; label: string }[];
}

export default function CustomDropdown({ value, onChange, options }: CustomDropdownProps) {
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
                onClick={() => setIsOpen(!isOpen)}
                className="w-full px-3 md:px-4 py-2.5 md:py-3 border-2 border-slate-200 rounded-xl focus:border-teal-500 focus:outline-none transition flex items-center justify-between bg-white hover:border-teal-300 min-w-[80px] md:min-w-[100px]"
            >
                <span className="font-medium text-slate-900 text-sm md:text-base">{selectedOption.label}</span>
                <ChevronDown 
                    size={18} 
                    className={`text-slate-500 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                />
            </button>

            {isOpen && (
                <div className="absolute z-10 w-full mt-1 bg-white border-2 border-slate-200 rounded-xl shadow-lg overflow-hidden">
                    {options.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            onClick={() => {
                                onChange(option.value);
                                setIsOpen(false);
                            }}
                            className={`w-full px-3 md:px-4 py-2.5 md:py-3 text-left hover:bg-teal-50 transition text-sm md:text-base ${
                                value === option.value
                                    ? 'bg-teal-50 text-teal-900 font-semibold'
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

