'use client';

import { ChevronLeft } from 'lucide-react';
import UveraaLogo from '@/components/UveraaLogo';

type Props = {
    canGoBack: boolean;
    onBack: () => void;
    /** 0-100 through this part's questions. */
    percent: number;
    /** Six master groups; the active one is highlighted in the segmented bar. */
    groupCount: number;
    activeGroup: number;
    answered: number;
    total: number;
    /** Inside another page: not sticky, and no wordmark (the host page already has one). */
    embedded?: boolean;
    /** The on-screen keyboard is up, so every pixel counts: a thinner bar with no wordmark. */
    compact?: boolean;
};

/**
 * Slim header: back, wordmark, question count, and a bar split into the six master groups
 * so people can see how the questionnaire is sectioned rather than a single long track.
 */
export default function QuizTopBar({
    canGoBack,
    onBack,
    percent,
    groupCount,
    activeGroup,
    answered,
    total,
    embedded = false,
    compact = false,
}: Props) {
    return (
        <header
            className={embedded ? '' : 'sticky top-[var(--chrome-top-h)] z-30'}
            style={{
                background: 'color-mix(in oklch, var(--q-cream) 88%, transparent)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
            }}
        >
            <div className={`mx-auto flex max-w-[640px] items-center justify-between px-4 ${compact ? 'h-10' : 'h-14'}`}>
                <button
                    type="button"
                    onClick={onBack}
                    disabled={!canGoBack}
                    aria-label="Previous question"
                    className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full transition disabled:opacity-0"
                    style={{ color: 'var(--q-ink)' }}
                >
                    <ChevronLeft size={22} />
                </button>

                {embedded ? (
                    <span
                        className="text-[11px] uppercase tracking-[0.16em]"
                        style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
                    >
                        Your profile
                    </span>
                ) : compact ? (
                    <span aria-hidden />
                ) : (
                    <UveraaLogo size={24} />
                )}

                <span
                    className="min-w-10 text-right text-[12px] tabular-nums"
                    style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
                    aria-label={`${answered} of ${total} questions answered`}
                >
                    {Math.min(answered + 1, total)}/{total}
                </span>
            </div>

            <div className={`mx-auto flex max-w-[640px] gap-1 px-4 ${compact ? 'pb-1.5' : 'pb-3'}`} aria-hidden>
                {Array.from({ length: groupCount }).map((_, i) => {
                    const fill = i < activeGroup ? 100 : i === activeGroup ? groupFill(percent, i, groupCount) : 0;
                    return (
                        <div
                            key={i}
                            className="h-[3px] flex-1 overflow-hidden rounded-full"
                            style={{ background: 'var(--q-hairline)' }}
                        >
                            <div
                                className="h-full rounded-full transition-[width] duration-500 ease-out"
                                style={{ width: `${fill}%`, background: 'var(--q-primary)' }}
                            />
                        </div>
                    );
                })}
            </div>
        </header>
    );
}

/**
 * How full the active group's segment is. The overall percent is spread evenly across
 * segments, which is close enough to read as "moving forward" without needing per-group
 * question counts in the header.
 */
function groupFill(percent: number, index: number, count: number): number {
    const span = 100 / count;
    const into = percent - span * index;
    return Math.max(8, Math.min(100, (into / span) * 100));
}
