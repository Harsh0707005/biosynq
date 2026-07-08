/** Format a stored quiz answer for display (arrays, legacy strings, measurement objects). */
import { formatWaistDisplay, waistCmFromAnswer } from '@/lib/quiz/measurements';

export function formatQuestionnaireValue(val: unknown): string | null {
    if (val == null || val === '') return null;
    if (Array.isArray(val)) {
        const parts = val.filter((v) => v != null && v !== '').map(String);
        return parts.length ? parts.join(' · ') : null;
    }
    if (typeof val === 'object') {
        const vo = val as Record<string, unknown>;
        if ('waistInCm' in vo) {
            const waistDisplay = formatWaistDisplay(val);
            if (waistDisplay) return waistDisplay;
        }
        const cm = vo.heightInCm ?? vo.value;
        if (cm != null) return String(Math.round(Number(cm)));
        return null;
    }
    if (typeof val === 'number') return String(Math.round(val));
    return String(val);
}

export { waistCmFromAnswer };

/** Normalize multi-select answers (legacy single string → array). */
export function normalizeMultiSelectAnswer(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    }
    if (typeof value === 'string' && value.trim().length > 0) {
        return [value.trim()];
    }
    return [];
}
