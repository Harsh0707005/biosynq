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
        if (isOpen) document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isOpen]);

    const selectedOption = options.find(opt => opt.value === value) || options[0];

    return (
        <div className="relative shrink-0" ref={dropdownRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="w-full px-3 py-3 focus:outline-none transition flex items-center justify-between bg-white"
                style={{
                    border: '2px solid #CCC',
                    borderRadius: '6px',
                    minWidth: '90px',
                    fontFamily: 'DM Sans, sans-serif',
                    ...(isOpen ? { borderColor: '#FF4800' } : {}),
                }}
            >
                <span className="text-sm font-medium" style={{ color: '#111111' }}>{selectedOption.label}</span>
                <ChevronDown
                    size={16}
                    className={`transition-transform shrink-0 ml-1 ${isOpen ? 'rotate-180' : ''}`}
                    style={{ color: '#666' }}
                />
            </button>

            {isOpen && (
                <div className="absolute z-10 w-full mt-1 bg-white overflow-hidden" style={{ border: '2px solid #CCC', borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
                    {options.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            onClick={() => {
                                onChange(option.value);
                                setIsOpen(false);
                            }}
                            className="w-full px-3 py-2.5 text-left transition text-sm"
                            style={{
                                fontFamily: 'DM Sans, sans-serif',
                                background: value === option.value ? '#FFF5F0' : '#fff',
                                color: value === option.value ? '#FF4800' : '#111111',
                                fontWeight: value === option.value ? 600 : 400,
                            }}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
