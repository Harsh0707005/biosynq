import { formatQuestionnaireValue } from '@/lib/quiz/formatAnswer';
import { QUIZ_PROGRESS_QUESTION_ID } from '@/lib/quiz/stuckQuestionnairePage';
import type { QuizScreen } from '@/lib/types/quiz';

export type QuestionnaireExportRow = {
    source: string;
    section: string;
    questionId: string;
    question: string;
    answer: string;
};

export type QuestionnaireExportMeta = {
    userName: string;
    userPhone?: string | null;
    progressLabel?: string | null;
};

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
        .replace(/^\w/, (c) => c.toUpperCase());
}

export function buildQuestionLabelMap(
    screens: QuizScreen[],
): Map<string, { question: string; section: string }> {
    const map = new Map<string, { question: string; section: string }>();
    for (const screen of screens) {
        const section = screen.title?.trim() || screen.id;
        for (const q of screen.questions ?? []) {
            if (!q?.id) continue;
            map.set(q.id, {
                question: q.question?.trim() || humanizeFieldKey(q.id),
                section,
            });
        }
    }
    return map;
}

function formatAnswerDeep(value: unknown): string {
    const formatted = formatQuestionnaireValue(value);
    if (formatted) return formatted;
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'number' || typeof value === 'string') return String(value);
    if (Array.isArray(value)) {
        if (value.length === 0) return 'None selected';
        return value.map((v) => formatAnswerDeep(v)).join('; ');
    }
    const o = asObj(value);
    if (o) {
        const parts = Object.entries(o).map(
            ([k, v]) => `${humanizeFieldKey(k)}: ${formatAnswerDeep(v)}`,
        );
        return parts.length ? parts.join('; ') : '—';
    }
    return String(value);
}

/** Nested category maps (e.g. secondary diet/activity) vs measurement/goal objects. */
function isNestedAnswerMap(value: unknown): boolean {
    const o = asObj(value);
    if (!o) return false;
    if (
        'waistInCm' in o ||
        'heightInCm' in o ||
        'primary_goals' in o ||
        'secondary_goals' in o ||
        'screenIndex' in o ||
        'completed' in o
    ) {
        return false;
    }
    const entries = Object.entries(o);
    if (entries.length === 0) return false;
    return entries.every(([, v]) => {
        if (v == null || typeof v !== 'object') return true;
        if (Array.isArray(v)) return true;
        const inner = v as Record<string, unknown>;
        return (
            'waistInCm' in inner ||
            'heightInCm' in inner ||
            'primary_goals' in inner ||
            'secondary_goals' in inner
        );
    });
}

function appendRows(
    data: Record<string, unknown>,
    source: string,
    sectionFallback: string,
    labelMap: Map<string, { question: string; section: string }>,
    rows: QuestionnaireExportRow[],
    depth: number,
): void {
    for (const [key, value] of Object.entries(data)) {
        if (key === QUIZ_PROGRESS_QUESTION_ID) continue;

        if (depth < 2 && isNestedAnswerMap(value)) {
            appendRows(
                value as Record<string, unknown>,
                source,
                humanizeFieldKey(key),
                labelMap,
                rows,
                depth + 1,
            );
            continue;
        }

        const meta = labelMap.get(key);
        rows.push({
            source,
            section: meta?.section ?? sectionFallback,
            questionId: key,
            question: meta?.question ?? humanizeFieldKey(key),
            answer: formatAnswerDeep(value),
        });
    }
}

/** Format `__lifestyle_progress__` using the same screen titles as the live quiz. */
export function formatProgressLabel(
    progressAnswer: unknown,
    screens: QuizScreen[],
): string | null {
    if (!screens.length) return null;
    if (progressAnswer && typeof progressAnswer === 'object') {
        if ((progressAnswer as { completed?: unknown }).completed === true) {
            return 'Completed';
        }
        const raw = (progressAnswer as { screenIndex?: unknown }).screenIndex;
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            const idx = Math.min(Math.max(0, Math.floor(raw)), screens.length - 1);
            const title = screens[idx]?.title?.trim() || screens[idx]?.id || `Screen ${idx + 1}`;
            const percent = Math.round(((idx + 1) / screens.length) * 100);
            return `${title} · ${percent}%`;
        }
    }
    if (typeof progressAnswer === 'number' && Number.isFinite(progressAnswer)) {
        const idx = Math.min(Math.max(0, Math.floor(progressAnswer)), screens.length - 1);
        const title = screens[idx]?.title?.trim() || screens[idx]?.id || `Screen ${idx + 1}`;
        const percent = Math.round(((idx + 1) / screens.length) * 100);
        return `${title} · ${percent}%`;
    }
    return null;
}

export function flattenQuestionnaireForExport(
    questionnaire: unknown,
    options: {
        source: string;
        screens?: QuizScreen[];
        sectionFallback?: string;
    },
): QuestionnaireExportRow[] {
    const q = asObj(questionnaire);
    if (!q || Object.keys(q).length === 0) return [];

    const labelMap = buildQuestionLabelMap(options.screens ?? []);
    const rows: QuestionnaireExportRow[] = [];
    appendRows(
        q,
        options.source,
        options.sectionFallback ?? 'Questionnaire',
        labelMap,
        rows,
        0,
    );
    return rows;
}

export function buildQuestionnaireExportRows(input: {
    primary: unknown;
    secondary?: unknown;
    screens?: QuizScreen[];
}): { rows: QuestionnaireExportRow[]; progressLabel: string | null } {
    const screens = input.screens ?? [];
    const primaryObj = asObj(input.primary);
    const progressLabel = formatProgressLabel(
        primaryObj?.[QUIZ_PROGRESS_QUESTION_ID],
        screens,
    );

    const rows = [
        ...flattenQuestionnaireForExport(input.primary, {
            source: 'Primary',
            screens,
            sectionFallback: 'Primary questionnaire',
        }),
        ...flattenQuestionnaireForExport(input.secondary, {
            source: 'Secondary',
            screens,
            sectionFallback: 'Secondary questionnaire',
        }),
    ];

    return { rows, progressLabel };
}
