'use client';

import { useRef, useEffect, useState } from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';

export interface IPDChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
}

const MODEL_OPTIONS = [
    { value: 'openai', label: 'OpenAI' },
    { value: 'claude', label: 'Claude' },
];

interface IPDChatPanelProps {
    messages: IPDChatMessage[];
    provider: 'openai' | 'claude';
    onProviderChange: (v: 'openai' | 'claude') => void;
    onSend: (message: string) => void;
    loading: boolean;
    disabled?: boolean;
    disabledReason?: string;
}

export default function IPDChatPanel({
    messages,
    provider,
    onProviderChange,
    onSend,
    loading,
    disabled,
    disabledReason,
}: IPDChatPanelProps) {
    const [input, setInput] = useState('');
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [messages, loading]);

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        const text = input.trim();
        if (!text || loading || disabled) return;
        setInput('');
        onSend(text);
    }

    return (
        <div className="flex flex-col h-full min-h-[420px] max-h-[calc(100vh-200px)] rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/80 shrink-0">
                <div className="flex items-center gap-2">
                    <Sparkles size={14} className="text-teal-600 shrink-0" />
                    <p className="text-sm font-semibold text-slate-800">IPD Assistant</p>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">Ask about this IPD or request edits. Changes preview on the left.</p>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-0">
                {messages.length === 0 && !loading && (
                    <p className="text-xs text-slate-400 text-center py-8 px-2">
                        {disabled
                            ? disabledReason ?? 'Generate IPD sections first.'
                            : 'Ask: “What is section 5 about?” or “Explain the pricing”. Edit: “Remove zinc from the stack”'}
                    </p>
                )}
                {messages.map((m) => (
                    <div
                        key={m.id}
                        className={`rounded-xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap ${
                            m.role === 'user'
                                ? 'bg-teal-500 text-white ml-4'
                                : 'bg-slate-50 text-slate-700 border border-slate-100 mr-2'
                        }`}
                    >
                        {m.content}
                    </div>
                ))}
                {loading && (
                    <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
                        <Loader2 size={12} className="animate-spin" />
                        Thinking…
                    </div>
                )}
            </div>

            <form onSubmit={handleSubmit} className="p-3 border-t border-slate-100 bg-white shrink-0 space-y-2">
                <div className="inline-flex">
                    <Dropdown
                        value={provider}
                        onChange={(v) => onProviderChange(v as 'openai' | 'claude')}
                        options={MODEL_OPTIONS}
                        disabled={loading || disabled}
                        className="w-28"
                    />
                </div>
                <div className="flex gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Ask a question or request a change…"
                        disabled={loading || disabled}
                        className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 disabled:opacity-50"
                    />
                    <button
                        type="submit"
                        disabled={loading || disabled || !input.trim()}
                        className="p-2 rounded-xl bg-teal-500 text-white hover:bg-teal-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                        {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                </div>
            </form>
        </div>
    );
}
