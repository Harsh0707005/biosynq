'use client';

import { formatQuestionnaireValue } from '@/lib/quiz/formatAnswer';

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}

/** Turn snake_case / camelCase keys into Title Case labels */
export function humanizeFieldKey(key: string): string {
    return key
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\w/, c => c.toUpperCase());
}

function AnswerValue({ value, depth }: { value: unknown; depth: number }) {
    if (value === null || value === undefined) {
        return <span className="text-slate-400">—</span>;
    }
    if (typeof value === 'boolean') {
        return <span className="text-slate-800">{value ? 'Yes' : 'No'}</span>;
    }
    if (typeof value === 'number' || typeof value === 'string') {
        return <span className="text-slate-800 wrap-break-word">{String(value)}</span>;
    }
    if (Array.isArray(value)) {
        if (value.length === 0) {
            return <span className="text-slate-400 italic">None selected</span>;
        }
        if (value.every(v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
            return (
                <ul className="list-disc pl-4 space-y-1 text-slate-800 text-sm">
                    {value.map((v, i) => (
                        <li key={i}>
                            {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}
                        </li>
                    ))}
                </ul>
            );
        }
        return (
            <ul className="space-y-3">
                {value.map((item, i) => (
                    <li key={i} className="border-l-2 border-teal-200/80 pl-3">
                        <AnswerValue value={item} depth={depth + 1} />
                    </li>
                ))}
            </ul>
        );
    }
    if (typeof value === 'object') {
        const o = value as Record<string, unknown>;
        return (
            <div className={`space-y-3 ${depth > 0 ? 'pl-3 border-l border-slate-200' : ''}`}>
                {Object.entries(o).map(([k, v]) => (
                    <div key={k}>
                        <p className="text-xs font-semibold text-slate-500">{humanizeFieldKey(k)}</p>
                        <div className="text-sm mt-1">
                            <AnswerValue value={v} depth={depth + 1} />
                        </div>
                    </div>
                ))}
            </div>
        );
    }
    return <span className="text-slate-800">{String(value)}</span>;
}

export default function HumanReadableQuestionnaire({ questionnaire, title }: { questionnaire: unknown; title?: string }) {
    const q = asObj(questionnaire);
    if (!q || Object.keys(q).length === 0) {
        return <p className="text-sm text-slate-400">{title ? `${title}: ` : ''}No data</p>;
    }

    const entries = Object.entries(q);

    return (
        <div className="space-y-4">
            {entries.map(([key, value]) => {
                const formatted = formatQuestionnaireValue(value);
                return (
                <div
                    key={key}
                    className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm"
                >
                    <h4 className="text-sm font-semibold text-slate-800 mb-2 pb-2 border-b border-slate-100">
                        {humanizeFieldKey(key)}
                    </h4>
                    <div className="text-sm">
                        {formatted ? (
                            <span className="text-slate-800 wrap-break-word">{formatted}</span>
                        ) : (
                            <AnswerValue value={value} depth={0} />
                        )}
                    </div>
                </div>
                );
            })}
        </div>
    );
}
