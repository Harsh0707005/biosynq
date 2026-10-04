'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { formatQuestionnaireValue } from '@/lib/quiz/formatAnswer';
import HumanReadableQuestionnaire, { humanizeFieldKey } from '@/components/admin/HumanReadableQuestionnaire';

type Answer = {
    id: string;
    part: 1 | 2 | null;
    question: string;
    answer: unknown;
};

type Payload = {
    user: {
        id: string;
        name: string | null;
        phoneNumber: string | null;
        hasCompletedQuizPart1: boolean;
        hasCompletedQuizPart2: boolean;
        ipdCount: number;
    };
    answered: number;
    part1Answered: number;
    part2Answered: number;
    firstSavedAt: string | null;
    lastSavedAt: string | null;
    sections: Array<{ id: string; title: string; questions: Answer[] }>;
    extras: Answer[];
    snapshot: Record<string, unknown>;
};

function AnswerText({ value }: { value: unknown }) {
    const formatted = formatQuestionnaireValue(value);
    if (formatted) return <span className="text-slate-800 wrap-break-word">{formatted}</span>;
    if (Array.isArray(value)) {
        return (
            <ul className="list-disc pl-4 space-y-0.5">
                {value.map((v, i) => (
                    <li key={i} className="text-slate-800">{String(v)}</li>
                ))}
            </ul>
        );
    }
    if (value && typeof value === 'object') {
        return (
            <div className="space-y-1">
                {Object.entries(value as Record<string, unknown>).map(([k, v]) => (
                    <p key={k} className="text-slate-800">
                        <span className="text-slate-500">{humanizeFieldKey(k)}: </span>
                        {formatQuestionnaireValue(v) ?? JSON.stringify(v)}
                    </p>
                ))}
            </div>
        );
    }
    if (value === null || value === undefined || value === '') {
        return <span className="text-slate-400">—</span>;
    }
    return <span className="text-slate-800">{String(value)}</span>;
}

function timestamp(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
}

/**
 * A person's saved questionnaire, read straight from their answers.
 *
 * An IPD is not required: this is the only place the answers of someone mid-flow — Part 1 done,
 * blood work booked, Part 2 still open — can be read at all.
 */
export default function UserQuestionnaireModal({
    userId,
    userName,
    onClose,
}: {
    userId: string;
    userName: string | null;
    onClose: () => void;
}) {
    const [data, setData] = useState<Payload | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [showSnapshot, setShowSnapshot] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetch(`/api/admin/users/${userId}/questionnaire`)
            .then((res) => {
                if (!res.ok) throw new Error('Could not load questionnaire');
                return res.json();
            })
            .then((payload) => {
                if (!cancelled) setData(payload);
            })
            .catch((e) => {
                if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load questionnaire');
            });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-900/50 p-4 overflow-y-auto"
            onClick={onClose}
        >
            <div
                className="mx-auto my-6 w-full max-w-3xl rounded-2xl bg-white shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
                    <div>
                        <h3 className="text-base font-semibold text-slate-900">
                            {userName || 'Questionnaire'}
                        </h3>
                        {data && (
                            <p className="mt-0.5 text-xs text-slate-500">
                                {data.answered} answers saved · Part 1: {data.part1Answered} · Part 2:{' '}
                                {data.part2Answered} · {timestamp(data.firstSavedAt)} →{' '}
                                {timestamp(data.lastSavedAt)}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-600 cursor-pointer"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="px-6 py-5">
                    {error && <p className="text-sm text-red-600">{error}</p>}
                    {!error && !data && <p className="text-sm text-slate-400">Loading…</p>}

                    {data && (
                        <>
                            {!data.user.hasCompletedQuizPart2 && (
                                <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                                    <p className="text-xs font-semibold text-amber-900">
                                        Part 2 not submitted
                                    </p>
                                    <p className="mt-1 text-xs text-amber-800">
                                        A plan is only generated once Part 2 is in, so this person has no
                                        IPD yet. Everything below is already saved.
                                    </p>
                                </div>
                            )}

                            {data.answered === 0 && (
                                <p className="text-sm text-slate-400">
                                    Nothing answered yet.
                                </p>
                            )}

                            {data.sections.map((section) => (
                                <div key={section.id} className="mb-5">
                                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                                        {section.title}
                                    </h4>
                                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                                        {section.questions.map((q) => (
                                            <div
                                                key={q.id}
                                                className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4"
                                            >
                                                <p className="text-sm text-slate-500">
                                                    {q.question}
                                                    {q.part === 2 && (
                                                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                                            PART 2
                                                        </span>
                                                    )}
                                                </p>
                                                <div className="text-sm">
                                                    <AnswerText value={q.answer} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}

                            {data.extras.length > 0 && (
                                <div className="mb-5">
                                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                                        Other saved answers
                                    </h4>
                                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                                        {data.extras.map((q) => (
                                            <div
                                                key={q.id}
                                                className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4"
                                            >
                                                <p className="text-sm text-slate-500">
                                                    {humanizeFieldKey(q.question)}
                                                </p>
                                                <div className="text-sm">
                                                    <AnswerText value={q.answer} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={() => setShowSnapshot((v) => !v)}
                                className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                            >
                                {showSnapshot ? 'Hide' : 'Show'} the snapshot a plan would be built from
                            </button>
                            {showSnapshot && (
                                <div className="mt-3">
                                    <HumanReadableQuestionnaire questionnaire={data.snapshot} />
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
