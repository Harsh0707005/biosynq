'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

interface QuizMilestoneNudgeProps {
    percent: number;
    message: string;
    onDismiss: () => void;
}

export default function QuizMilestoneNudge({ percent, message, onDismiss }: QuizMilestoneNudgeProps) {
    useEffect(() => {
        const timer = window.setTimeout(onDismiss, 5000);
        return () => window.clearTimeout(timer);
    }, [onDismiss]);

    return (
        <div
            className="fixed left-1/2 z-50 -translate-x-1/2 px-4 w-full max-w-sm"
            style={{ top: 'calc(var(--header-h) + 12px)' }}
            role="status"
            aria-live="polite"
        >
            <div
                className="flex items-start gap-3 p-4 shadow-lg"
                style={{
                    background: '#111111',
                    borderRadius: '8px',
                    border: '2px solid #FF4800',
                    fontFamily: 'DM Sans, sans-serif',
                }}
            >
                <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: '#FF4800' }}>
                        {percent}% complete
                    </p>
                    <p className="text-sm font-semibold mt-1 text-white">{message}</p>
                </div>
                <button
                    type="button"
                    onClick={onDismiss}
                    className="shrink-0 p-1 rounded transition opacity-70 hover:opacity-100"
                    style={{ color: '#FFFFFF' }}
                    aria-label="Dismiss"
                >
                    <X size={16} />
                </button>
            </div>
        </div>
    );
}
