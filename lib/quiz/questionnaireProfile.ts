import { formatQuestionnaireValue, normalizeMultiSelectAnswer } from '@/lib/quiz/formatAnswer';
import { normalizeWaistInResponses, waistCmFromAnswer } from '@/lib/quiz/measurements';
import { calculateTSI } from '@/lib/scoring/calculateScores';
import type { QuizResponses } from '@/lib/types/quiz';

export type QuestionnaireProfile = {
    bmi: string | null;
    waist: string | null;
    height: string | null;
    weight: string | null;
    city: string | null;
    diet: string | null;
    alcohol: string | null;
    smoking: string | null;
    medications: string | null;
    primaryGoal: string | null;
    secondaryGoal: string | null;
    stressBand: string | null;
    occupationActivity: string | null;
    sleep: string | null;
};

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}

function firstFormatted(q: Record<string, unknown>, ...keys: string[]): string | null {
    for (const k of keys) {
        const formatted = formatQuestionnaireValue(q[k]);
        if (formatted) return formatted;
    }
    return null;
}

/** Merge city / goals from QuestionnaireResponse (start flow) into quiz answer map. */
export function mergeQuestionnaireExtras(
    quiz: Record<string, unknown>,
    questionnaireResponse?: unknown,
): Record<string, unknown> {
    const merged = { ...quiz };
    const extra = asObj(questionnaireResponse);
    if (!extra) return merged;

    if (merged.city == null && typeof extra.city === 'string' && extra.city.trim()) {
        merged.city = extra.city.trim();
    }
    if (merged.goals == null && extra.goals && typeof extra.goals === 'object') {
        merged.goals = extra.goals;
    }
    if (
        merged.primaryGoal == null &&
        typeof extra.primaryGoal === 'string' &&
        extra.primaryGoal.trim()
    ) {
        merged.primaryGoal = extra.primaryGoal.trim();
    }
    return merged;
}

export function computeBmiFromQuestionnaire(q: Record<string, unknown>): string | null {
    const stored = firstFormatted(q, 'bmi', 'BMI');
    if (stored) return stored;

    const weightKg = Number(q.weight ?? q.weightKg);
    const heightObj = q.height;
    if (!Number.isFinite(weightKg) || weightKg <= 0 || !heightObj || typeof heightObj !== 'object') {
        return null;
    }
    const ho = heightObj as Record<string, unknown>;
    const heightCm = Number(ho.heightInCm ?? ho.value);
    if (!Number.isFinite(heightCm) || heightCm <= 0) return null;

    const bmi = weightKg / (heightCm / 100) ** 2;
    return Number.isFinite(bmi) ? bmi.toFixed(1) : null;
}

export function tsiToStressBand(tsi: number): string {
    if (tsi <= 2) return 'Band 1 — Minimal';
    if (tsi <= 5) return 'Band 2 — Mild';
    if (tsi <= 8) return 'Band 3 — Moderate';
    return 'Band 4 — Severe';
}

function extractGoals(q: Record<string, unknown>): { primary: string | null; secondary: string | null } {
    const goals = q.goals;
    if (goals && typeof goals === 'object' && !Array.isArray(goals)) {
        const g = goals as Record<string, unknown>;
        const primary = Array.isArray(g.primary_goals)
            ? g.primary_goals.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            : [];
        const secondary = Array.isArray(g.secondary_goals)
            ? g.secondary_goals.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            : [];
        return {
            primary: primary[0] ?? null,
            secondary: secondary[0] ?? null,
        };
    }
    if (typeof goals === 'string' && goals.trim()) {
        return { primary: goals.trim(), secondary: null };
    }
    return {
        primary: firstFormatted(q, 'primaryGoal', 'primary_goal', 'goal'),
        secondary: firstFormatted(q, 'secondaryGoal', 'secondary_goal', 'secondGoal'),
    };
}

function extractMedications(
    q: Record<string, unknown>,
    secondary?: Record<string, unknown> | null,
): string | null {
    const parts: string[] = [];

    const details = normalizeMultiSelectAnswer(q.medicationDetails);
    if (details.length) parts.push(...details);

    const singleMed = firstFormatted(q, 'medicationDetails', 'medications', 'meds', 'currentMedications');
    if (singleMed && !parts.includes(singleMed)) parts.push(singleMed);

    if (q.takingAnticoagulants === 'Yes — I take a blood-thinning medication') {
        parts.push('Blood-thinning medication');
    }
    if (q.medicationForCondition === 'Yes' && !details.length && !singleMed) {
        parts.push('Medication for diagnosed condition (unspecified)');
    }

    const medical = asObj(secondary?.medical);
    const conditionDetails = medical?.conditionDetails;
    if (Array.isArray(conditionDetails)) {
        for (const row of conditionDetails) {
            const o = asObj(row);
            if (!o) continue;
            const condition = typeof o.condition === 'string' ? o.condition : '';
            const med = typeof o.medication === 'string' ? o.medication : '';
            const medDetails =
                typeof o.medicationDetails === 'string' ? o.medicationDetails.trim() : '';
            if (med === 'Yes' && medDetails) {
                parts.push(condition ? `${condition}: ${medDetails}` : medDetails);
            } else if (condition && med === 'Yes') {
                parts.push(`${condition} (on medication)`);
            }
        }
    }

    const uniq = [...new Set(parts.map((p) => p.trim()).filter(Boolean))];
    return uniq.length ? uniq.join(' · ') : null;
}

function extractOccupationActivity(q: Record<string, unknown>): string | null {
    const daily = firstFormatted(q, 'dailyActivityLevel', 'occupation', 'activityLevel', 'activity');
    const exercise = firstFormatted(
        q,
        'exerciseType',
        'exerciseDaysPerWeek',
        'exerciseFrequency',
    );
    if (daily && exercise) return `${daily} · ${exercise}`;
    return daily ?? exercise;
}

function extractSleepSummary(q: Record<string, unknown>): string | null {
    const hours = firstFormatted(q, 'sleepHours', 'sleep', 'sleepDuration');
    const quality = firstFormatted(q, 'sleepQuality');
    if (hours && quality) return `${hours} · ${quality}`;
    return hours ?? quality;
}

/**
 * Derive IPD / doctor-report profile fields from stored questionnaire JSON.
 * Pass severityIndices from clinicalEvaluation when available (for stress band).
 */
export function extractQuestionnaireProfile(
    questionnaire: unknown,
    options?: {
        secondaryQuestionnaire?: unknown;
        severityIndices?: Record<string, number> | null;
        questionnaireResponse?: unknown;
    },
): QuestionnaireProfile {
    const raw = asObj(questionnaire) ?? {};
    const q = mergeQuestionnaireExtras(raw, options?.questionnaireResponse);
    const secondary = asObj(options?.secondaryQuestionnaire);

    const { primary, secondary: secondaryGoal } = extractGoals(q);

    let stressBand: string | null = null;
    const tsiFromEval = options?.severityIndices?.TSI;
    if (typeof tsiFromEval === 'number' && Number.isFinite(tsiFromEval)) {
        stressBand = tsiToStressBand(tsiFromEval);
    } else {
        try {
            const tsi = calculateTSI(q as QuizResponses);
            stressBand = tsiToStressBand(tsi);
        } catch {
            stressBand = firstFormatted(q, 'stressBand', 'stressLevel', 'stress');
        }
    }

    return {
        bmi: computeBmiFromQuestionnaire(q),
        waist: firstFormatted(q, 'waist_cm', 'waist', 'waistCircumference'),
        height: firstFormatted(q, 'height', 'heightCm'),
        weight: firstFormatted(q, 'weight', 'weightKg'),
        city: firstFormatted(q, 'city', 'location', 'state'),
        diet: firstFormatted(q, 'dietType', 'diet', 'dietaryPreference', 'dietaryType'),
        alcohol: firstFormatted(q, 'alcoholFrequency', 'alcohol', 'alcoholConsumption'),
        smoking: firstFormatted(q, 'smokingStatus', 'smoking'),
        medications: extractMedications(q, secondary),
        primaryGoal: primary,
        secondaryGoal,
        stressBand,
        occupationActivity: extractOccupationActivity(q),
        sleep: extractSleepSummary(q),
    };
}

/** Lookup with profile-first resolution, then legacy key fallbacks. */
export function profileField(
    profile: QuestionnaireProfile,
    q: Record<string, unknown> | null,
    field: keyof QuestionnaireProfile,
    ...legacyKeys: string[]
): string {
    const fromProfile = profile[field];
    if (fromProfile) return fromProfile;
    if (!q) return '—';
    return firstFormatted(q, ...legacyKeys) ?? '—';
}

/**
 * Merge start-flow extras and attach canonical display keys for IPD storage / LLM prompts.
 */
export function enrichQuestionnaireSnapshot(
    questionnaire: unknown,
    options?: {
        secondaryQuestionnaire?: unknown;
        severityIndices?: Record<string, number> | null;
        questionnaireResponse?: unknown;
    },
): Record<string, unknown> {
    const raw = asObj(questionnaire) ?? {};
    const merged = mergeQuestionnaireExtras(raw, options?.questionnaireResponse);
    const profile = extractQuestionnaireProfile(merged, options);
    const waistCm = waistCmFromAnswer(merged.waist_cm);

    return {
        ...normalizeWaistInResponses(merged),
        ...(profile.bmi ? { bmi: profile.bmi } : {}),
        ...(waistCm != null ? { waist_cm: waistCm, waist: String(Math.round(waistCm)) } : {}),
        ...(profile.city ? { city: profile.city } : {}),
        ...(profile.primaryGoal ? { primaryGoal: profile.primaryGoal } : {}),
        ...(profile.secondaryGoal ? { secondaryGoal: profile.secondaryGoal } : {}),
        ...(profile.stressBand ? { stressBand: profile.stressBand } : {}),
        ...(profile.medications ? { medicationsSummary: profile.medications } : {}),
        ...(profile.occupationActivity ? { occupationActivity: profile.occupationActivity } : {}),
        ...(profile.alcohol && !merged.alcoholFrequency ? { alcoholFrequency: profile.alcohol } : {}),
    };
}
