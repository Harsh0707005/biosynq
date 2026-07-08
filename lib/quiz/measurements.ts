type MeasurementObject = {
    value?: unknown;
    unit?: unknown;
    waistInCm?: unknown;
    heightInCm?: unknown;
    feet?: unknown;
    inches?: unknown;
};

function asMeasurementObject(val: unknown): MeasurementObject | null {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
    return val as MeasurementObject;
}

/** Extract waist circumference in cm from a stored quiz answer (number or { value, unit, waistInCm }). */
export function waistCmFromAnswer(val: unknown): number | null {
    if (val == null || val === '') return null;

    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        return val;
    }

    if (typeof val === 'string') {
        const n = Number(val);
        return Number.isFinite(n) && n > 0 ? n : null;
    }

    const o = asMeasurementObject(val);
    if (!o) return null;

    if (o.heightInCm != null || o.unit === 'ft_in') return null;

    if (o.waistInCm != null) {
        const cm = Number(o.waistInCm);
        return Number.isFinite(cm) && cm > 0 ? cm : null;
    }

    const raw = Number(o.value);
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return o.unit === 'inch' ? raw * 2.54 : raw;
}

/** Normalize waist_cm to a cm number for scoring, IPD snapshots, and assessments. */
export function normalizeWaistInResponses<T extends Record<string, unknown>>(responses: T): T {
    if (!('waist_cm' in responses)) return responses;

    const waistCm = waistCmFromAnswer(responses.waist_cm);
    if (waistCm == null) {
        const { waist_cm: _removed, ...rest } = responses;
        return rest as T;
    }

    return { ...responses, waist_cm: waistCm };
}

/** Human-readable waist value for reports and admin views. */
export function formatWaistDisplay(val: unknown): string | null {
    if (val == null || val === '') return null;

    const cm = waistCmFromAnswer(val);
    if (cm == null) return null;

    const o = asMeasurementObject(val);
    if (o?.unit === 'inch' && o.value != null && o.value !== '') {
        return `${o.value} in (${Math.round(cm)} cm)`;
    }

    return String(Math.round(cm));
}
