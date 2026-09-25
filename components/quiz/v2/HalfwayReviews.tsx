'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, Star } from 'lucide-react';
import { REVIEWS } from '@/components/plan/planContent';

/**
 * Shown once, halfway through the questionnaire.
 *
 * Halfway is where people wonder whether the rest is worth their time, so this is the moment
 * to show them someone who finished. One review at a time, quiet enough not to read as an ad
 * on a phone, and a single way onward.
 */

const ROTATE_MS = 6000;

type Props = {
    percent: number;
    onContinue: () => void;
};

export default function HalfwayReviews({ percent, onContinue }: Props) {
    const [index, setIndex] = useState(0);
    const [paused, setPaused] = useState(false);

    const show = useCallback((next: number) => {
        setIndex(((next % REVIEWS.length) + REVIEWS.length) % REVIEWS.length);
    }, []);

    useEffect(() => {
        if (paused) return;
        const timer = window.setInterval(() => setIndex((i) => (i + 1) % REVIEWS.length), ROTATE_MS);
        return () => window.clearInterval(timer);
    }, [paused]);

    const review = REVIEWS[index];

    return (
        <div className="quiz-step-enter flex min-h-[62vh] flex-col justify-center">
            <p
                className="text-[11px] uppercase tracking-[0.16em]"
                style={{ color: 'var(--q-primary)', fontFamily: 'var(--q-mono)' }}
            >
                {percent}% complete
            </p>

            <h1
                className="mt-4 text-[30px] leading-[1.08] tracking-[-0.02em] sm:text-[38px]"
                style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-serif)', fontWeight: 500 }}
            >
                You&apos;re halfway there.
            </h1>

            <p
                className="mt-3 max-w-[46ch] text-[15px] leading-relaxed"
                style={{ color: 'var(--q-ink-2)', fontFamily: 'var(--q-sans)' }}
            >
                The rest takes about four minutes, and it is what makes your kit yours.
            </p>

            <div
                className="mt-7 rounded-2xl p-5"
                style={{ background: 'var(--q-paper)', border: '1px solid var(--q-hairline)' }}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onTouchStart={() => setPaused(true)}
            >
                <div className="flex items-center gap-2" aria-hidden="true">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                            key={i}
                            size={13}
                            strokeWidth={1.5}
                            style={{
                                color: 'var(--q-primary)',
                                fill: i < review.stars ? 'var(--q-primary)' : 'transparent',
                            }}
                        />
                    ))}
                </div>

                <blockquote
                    className="mt-3 text-[15px] leading-relaxed"
                    style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
                >
                    “{review.quote}”
                </blockquote>

                <div className="mt-3 flex items-center gap-2">
                    <span
                        className="text-[12.5px] font-medium"
                        style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
                    >
                        {review.name}
                    </span>
                    <span className="text-[12px]" style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}>
                        {review.place} · {review.tenure}
                    </span>
                    <BadgeCheck
                        size={14}
                        className="ml-auto shrink-0"
                        style={{ color: 'var(--q-primary)' }}
                        aria-label="Verified customer"
                    />
                </div>

                <div className="mt-4 flex items-center gap-1.5" role="tablist" aria-label="Reviews">
                    {REVIEWS.map((r, i) => (
                        <button
                            key={r.name}
                            type="button"
                            role="tab"
                            aria-selected={i === index}
                            aria-label={`Show review from ${r.name}`}
                            onClick={() => show(i)}
                            className="h-1.5 rounded-full transition-all"
                            style={{
                                width: i === index ? 20 : 6,
                                background: i === index ? 'var(--q-primary)' : 'var(--q-hairline)',
                            }}
                        />
                    ))}
                </div>
            </div>

            <button
                type="button"
                onClick={onContinue}
                className="group mt-8 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full text-[16px] font-medium text-white outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--q-primary)] focus-visible:ring-offset-2 active:scale-[0.99] sm:w-auto sm:self-start sm:px-10"
                style={{ background: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
            >
                Keep going
                <ArrowRight size={18} className="transition group-hover:translate-x-0.5" />
            </button>
        </div>
    );
}
