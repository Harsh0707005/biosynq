'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';

type Props = {
    eyebrow: string;
    title: string;
    /** Each line describes real work being done, in order. */
    lines: string[];
    /** How long each line stays "in progress" before it ticks. */
    stepMs?: number;
};

/**
 * Shown while answers are saved and the report is prepared. The lines tick through at a
 * steady pace so the wait reads as progress; the parent decides when to leave, once the
 * real work has finished, so this never hides a slow request or invents a delay on its own.
 */
export default function CalculatingScreen({ eyebrow, title, lines, stepMs = 750 }: Props) {
    const [done, setDone] = useState(0);

    useEffect(() => {
        if (done >= lines.length) return;
        const id = window.setTimeout(() => setDone((d) => d + 1), stepMs);
        return () => window.clearTimeout(id);
    }, [done, lines.length, stepMs]);

    return (
        <div
            className="quiz-step-enter flex min-h-[70vh] flex-col items-center justify-center text-center"
            role="status"
            aria-live="polite"
        >
            <div className="relative h-20 w-20">
                <svg viewBox="0 0 80 80" className="h-20 w-20 animate-spin" style={{ animationDuration: '1.4s' }}>
                    <circle cx="40" cy="40" r="34" fill="none" strokeWidth="5" style={{ stroke: 'var(--q-hairline)' }} />
                    <circle
                        cx="40"
                        cy="40"
                        r="34"
                        fill="none"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray="60 214"
                        style={{ stroke: 'var(--q-primary)' }}
                    />
                </svg>
            </div>

            <p
                className="mt-8 text-[11px] uppercase tracking-[0.16em]"
                style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
            >
                {eyebrow}
            </p>
            <h1
                className="mt-3 max-w-[18ch] text-[30px] leading-[1.1] tracking-[-0.02em]"
                style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-serif)', fontWeight: 500 }}
            >
                {title}
            </h1>

            <ul className="mt-9 w-full max-w-[320px] space-y-3 text-left">
                {lines.map((line, i) => {
                    const state = i < done ? 'done' : i === done ? 'active' : 'pending';
                    return (
                        <li key={line} className="flex items-center gap-3">
                            <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors duration-300"
                                style={{
                                    background: state === 'done' ? 'var(--q-primary)' : 'transparent',
                                    border: state === 'done' ? 'none' : '1.5px solid var(--q-hairline)',
                                }}
                            >
                                {state === 'done' && <Check size={14} color="white" strokeWidth={3} />}
                                {state === 'active' && (
                                    <span className="h-2 w-2 animate-pulse rounded-full" style={{ background: 'var(--q-primary)' }} />
                                )}
                            </span>
                            <span
                                className="text-[15px] transition-colors duration-300"
                                style={{
                                    color: state === 'pending' ? 'var(--q-muted)' : 'var(--q-ink)',
                                    fontFamily: 'var(--q-sans)',
                                }}
                            >
                                {line}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
