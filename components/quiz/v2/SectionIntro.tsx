'use client';

import { ArrowRight } from 'lucide-react';

/**
 * Why we ask each part. Kept deliberately modest: these screens set expectations for the
 * next few questions, they do not make claims about outcomes.
 */
const GROUP_COPY: Record<number, { title: string; body: string }> = {
    0: {
        title: "Let's start with you",
        body: 'Age, height and body composition all change what your body needs, so we start there.',
    },
    1: {
        title: 'Energy, sleep and stress',
        body: 'How you feel day to day says a lot about what your body is running low on.',
    },
    2: {
        title: 'Gut, skin, hair and immunity',
        body: 'Small signals here often point to specific nutrients worth checking.',
    },
    3: {
        title: 'Hormonal health',
        body: 'Hormones shape how your body uses nutrients, so a few questions here help us get it right.',
    },
    4: {
        title: 'How you eat and move',
        body: 'Your diet and activity decide what you already get and what might be missing.',
    },
    5: {
        title: 'Your health background',
        body: 'So anything we recommend is safe alongside your conditions and medicines.',
    },
};

type Props = {
    groupIndex: number;
    groupCount: number;
    groupLabel: string;
    questionCount: number;
    isFirst: boolean;
    onContinue: () => void;
};

export default function SectionIntro({ groupIndex, groupCount, groupLabel, questionCount, isFirst, onContinue }: Props) {
    const copy = GROUP_COPY[groupIndex] ?? { title: groupLabel, body: '' };

    return (
        <div className="quiz-step-enter flex min-h-[62vh] flex-col justify-center">
            <p
                className="text-[11px] uppercase tracking-[0.16em]"
                style={{ color: 'var(--q-primary)', fontFamily: 'var(--q-mono)' }}
            >
                Part {groupIndex + 1} of {groupCount} · {groupLabel}
            </p>

            <h1
                className="mt-4 text-[34px] leading-[1.08] tracking-[-0.02em] sm:text-[42px]"
                style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-serif)', fontWeight: 500 }}
            >
                {copy.title}
            </h1>

            {copy.body && (
                <p
                    className="mt-4 max-w-[46ch] text-[16px] leading-relaxed"
                    style={{ color: 'var(--q-ink-2)', fontFamily: 'var(--q-sans)' }}
                >
                    {copy.body}
                </p>
            )}

            <p className="mt-6 text-[13px]" style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}>
                {questionCount} {questionCount === 1 ? 'question' : 'questions'}
                {isFirst ? ' to start · your answers save as you go' : ''}
            </p>

            <button
                type="button"
                onClick={onContinue}
                className="group mt-10 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full text-[16px] font-medium text-white outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--q-primary)] focus-visible:ring-offset-2 active:scale-[0.99] sm:w-auto sm:self-start sm:px-10"
                style={{ background: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
            >
                {isFirst ? 'Start' : 'Continue'}
                <ArrowRight size={18} className="transition group-hover:translate-x-0.5" />
            </button>
        </div>
    );
}
