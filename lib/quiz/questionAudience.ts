/**
 * Which questions, and which answer options, belong to which gender.
 *
 * Visibility used to hang off each question's own conditional: "PCOS" asked about gender, but the
 * questions after it asked about the answer before it ("severe PMS" depends on "periods regular").
 * Anyone with a stale answer in that chain, from changing their gender on the details form, from
 * an earlier sitting or from a shared device, was shown the rest of it. The rule is stated here
 * once instead, and applied wherever answers are shown, saved or scored.
 */

export const FEMALE_ONLY_QUESTION_IDS: ReadonlySet<string> = new Set([
    'pregnant',
    'breastfeeding',
    'periodsRegular',
    'periodsHeavyPainful',
    'pmsSeverity',
    'pcosDiagnosed',
    'cycleLength',
    'pmsSymptoms',
]);

export const MALE_ONLY_QUESTION_IDS: ReadonlySet<string> = new Set([
    'maleHormonalSymptoms',
    'hormonalChangeDuration',
    'sexualDrive',
]);

/** Options inside a shared question that only make sense for one gender. */
const FEMALE_ONLY_OPTIONS: Record<string, string[]> = {
    diagnosedConditions: ['PCOS'],
};
const MALE_ONLY_OPTIONS: Record<string, string[]> = {
    diagnosedConditions: ['Sexual performance concerns'],
};

/** False when a question is for the other gender, or when we do not yet know which this is. */
export function isQuestionForGender(questionId: string, gender: unknown): boolean {
    if (FEMALE_ONLY_QUESTION_IDS.has(questionId)) return gender === 'Female';
    if (MALE_ONLY_QUESTION_IDS.has(questionId)) return gender === 'Male';
    return true;
}

/** Drops the options that belong to the other gender. Unknown gender keeps the shared list intact. */
export function optionsForGender(questionId: string, options: string[], gender: unknown): string[] {
    const female = FEMALE_ONLY_OPTIONS[questionId] ?? [];
    const male = MALE_ONLY_OPTIONS[questionId] ?? [];
    if (gender === 'Male') return options.filter((o) => !female.includes(o));
    if (gender === 'Female') return options.filter((o) => !male.includes(o));
    return options.filter((o) => !female.includes(o) && !male.includes(o));
}

/**
 * Removes anything answered for the other gender from a set of saved answers, including options
 * of a shared multi-select, so it cannot reach a score or a plan.
 */
export function stripInapplicableAnswers<T extends Record<string, unknown>>(answers: T, gender: unknown): T {
    const out: Record<string, unknown> = {};
    for (const [id, value] of Object.entries(answers)) {
        if (!isQuestionForGender(id, gender)) continue;
        if (Array.isArray(value) && (FEMALE_ONLY_OPTIONS[id] || MALE_ONLY_OPTIONS[id])) {
            const allowed = new Set(optionsForGender(id, value.map(String), gender));
            out[id] = value.filter((v) => allowed.has(String(v)));
        } else {
            out[id] = value;
        }
    }
    return out as T;
}

/** The question ids whose saved answers no longer apply to this gender. */
export function inapplicableQuestionIds(gender: unknown): string[] {
    if (gender === 'Male') return [...FEMALE_ONLY_QUESTION_IDS];
    if (gender === 'Female') return [...MALE_ONLY_QUESTION_IDS];
    return [];
}
