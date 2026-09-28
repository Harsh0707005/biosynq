'use client';

import { ListChecks, Plus, X } from 'lucide-react';
import {
    ADMIN_CHOICE_MAX_OPTIONS,
    choiceOptionMaxLength,
    normalizeChoiceOptions,
    validateAdminChoice,
    type AdminChoiceMode,
} from '@/lib/whatsapp/adminChoice';

interface ChatChoiceComposerProps {
    enabled: boolean;
    onEnabledChange: (enabled: boolean) => void;
    mode: AdminChoiceMode;
    onModeChange: (mode: AdminChoiceMode) => void;
    options: string[];
    onOptionsChange: (options: string[]) => void;
    disabled?: boolean;
    /** `field` matches the bordered icon buttons on the IPD composer. */
    variant?: 'toolbar' | 'field';
}

export function chatChoiceError(enabled: boolean, mode: AdminChoiceMode, options: string[]): string | null {
    if (!enabled) return null;
    return validateAdminChoice({ mode, options: normalizeChoiceOptions(options) });
}

export function ChatChoiceToggle({
    enabled,
    onEnabledChange,
    disabled,
    variant = 'toolbar',
}: Pick<ChatChoiceComposerProps, 'enabled' | 'onEnabledChange' | 'disabled' | 'variant'>) {
    const field = variant === 'field';
    return (
        <button
            type="button"
            onClick={() => onEnabledChange(!enabled)}
            disabled={disabled}
            title={enabled ? 'Remove choices' : 'Add single or multiple choice options'}
            aria-label={enabled ? 'Remove choices' : 'Add choices'}
            aria-pressed={enabled}
            className={
                field
                    ? `p-2 rounded-xl border transition-colors shrink-0 flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed ${
                          enabled
                              ? 'border-teal-400 bg-teal-50 text-teal-700'
                              : 'border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                      }`
                    : `h-9 w-9 sm:h-auto sm:w-auto p-1.5 rounded-md transition-colors flex items-center justify-center disabled:opacity-50 ${
                          enabled
                              ? 'text-teal-700 bg-teal-50 hover:bg-teal-100'
                              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                      }`
            }
        >
            <ListChecks size={field ? 16 : 14} />
        </button>
    );
}

export function ChatChoicePanel({
    enabled,
    mode,
    onModeChange,
    options,
    onOptionsChange,
    disabled,
}: Omit<ChatChoiceComposerProps, 'onEnabledChange'>) {
    if (!enabled) return null;

    const displayMax = choiceOptionMaxLength(mode, Math.max(normalizeChoiceOptions(options).length, 2));

    function updateOption(index: number, value: string) {
        onOptionsChange(options.map((option, i) => (i === index ? value : option)));
    }

    return (
        <div className="mb-2 rounded-lg border border-teal-100 bg-teal-50/50 p-2.5 space-y-2 max-h-52 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-800">Choices</p>
                <div className="inline-flex rounded-lg border border-teal-200 bg-white p-0.5">
                    {(['single', 'multiple'] as const).map((value) => (
                        <button
                            key={value}
                            type="button"
                            disabled={disabled}
                            onClick={() => onModeChange(value)}
                            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                mode === value ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                            }`}
                        >
                            {value === 'single' ? 'Single' : 'Multiple'}
                        </button>
                    ))}
                </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
                {mode === 'single'
                    ? 'The user taps one option on WhatsApp. Up to 3 options are buttons; 4–10 open as a list.'
                    : 'WhatsApp cannot multi-select. The user gets a numbered list and replies with every number that applies, for example 1, 3.'}
            </p>
            <div className="space-y-1.5">
                {options.map((option, index) => {
                    const length = option.replace(/\s+/g, ' ').trim().length;
                    const over = length > displayMax;
                    return (
                        <div key={index} className="flex items-center gap-1.5">
                            <span className="w-4 text-[11px] text-slate-400 shrink-0 text-right">{index + 1}</span>
                            <input
                                value={option}
                                onChange={(e) => updateOption(index, e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') e.preventDefault();
                                }}
                                maxLength={displayMax + 20}
                                disabled={disabled}
                                placeholder={`Option ${index + 1}`}
                                className={`flex-1 min-w-0 px-2.5 py-1.5 text-xs border rounded-lg bg-white focus:outline-none focus:border-teal-400 disabled:opacity-50 ${
                                    over ? 'border-red-300' : 'border-slate-200'
                                }`}
                            />
                            <span className={`text-[10px] tabular-nums shrink-0 w-9 text-right ${over ? 'text-red-500' : 'text-slate-400'}`}>
                                {length}/{displayMax}
                            </span>
                            <button
                                type="button"
                                disabled={disabled || options.length <= 2}
                                onClick={() => onOptionsChange(options.filter((_, i) => i !== index))}
                                className="h-7 w-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30 flex items-center justify-center shrink-0"
                                aria-label={`Remove option ${index + 1}`}
                            >
                                <X size={12} />
                            </button>
                        </div>
                    );
                })}
            </div>
            <button
                type="button"
                disabled={disabled || options.length >= ADMIN_CHOICE_MAX_OPTIONS}
                onClick={() => onOptionsChange([...options, ''])}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 disabled:opacity-40"
            >
                <Plus size={12} />
                Add option
            </button>
        </div>
    );
}
