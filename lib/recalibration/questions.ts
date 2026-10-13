/**
 * The recalibration questionnaire a person fills near the end of a kit, so the next month's plan can
 * be rebuilt. Source of truth is UVERAA_MONTH_2_RECALIBRATION_QUESTIONNAIRE_FINAL.xlsx; field names
 * below are that sheet's "Field Name" column, so what the clinical team reads matches the sheet.
 *
 * The same module runs in the browser (to render) and on the server (to validate a submission), so
 * "what is asked" and "what must be answered" cannot drift apart. It is pure: everything that depends
 * on the person (their goals, their stress supplement, their gender) arrives in `RecalContext`.
 */

export type RecalGoals = { primary_goals: string[]; secondary_goals: string[] };

/** Everything the questionnaire adapts to, gathered from the person's earlier months. */
export type RecalContext = {
    /** The kit being planned: 2 = Month 2, 3 = Month 3, … */
    cycleNumber: number;
    firstName: string;
    /** 'Female' | 'Male' | … as answered at onboarding. */
    gender: string | null;
    goals: RecalGoals | null;
    /** Asked only when the person reported stress symptoms at onboarding. */
    showStressQuestion: boolean;
    /** Display name of the stress-relevant supplement in their live stack, if any. */
    stressSupplementName: string | null;
    /** Conditions, medicines and supplements on file, shown back for confirmation. */
    onFile: { conditions: string[]; medications: string[]; supplements: string[] };
    /** Their own tracked last month, shown before they self-report. null when nothing was tracked. */
    adherence: { daysTaken: number; totalDays: number; pct: number } | null;
    /** Biotin is in the stack: a blood draw needs it paused first. */
    hasBiotin: boolean;
};

export type RecalAnswers = Record<string, unknown>;

type ShowIf = { id: string; equals?: string; includes?: string; includesAny?: string[] };

/** A line of free text revealed under an answer (a diagnosis name, a medicine, a reaction). */
export type RecalDetail = {
    id: string;
    label: string;
    placeholder: string;
    /** Revealed when the field's answer matches. */
    when: { equals?: string; includesAny?: string[] };
    required: boolean;
};

export type RecalField =
    | {
          kind: 'single';
          id: string;
          /** Short row label when several fields share a screen. */
          label?: string;
          options: string[];
          detail?: RecalDetail;
          showIf?: ShowIf;
      }
    | {
          kind: 'multi';
          id: string;
          options: string[];
          /** Choosing this clears every other choice. */
          noneOption?: string;
          details?: RecalDetail[];
      }
    | { kind: 'text'; id: string; label?: string; placeholder: string; optional: boolean }
    | { kind: 'goals'; id: string; showIf?: ShowIf };

export type RecalStep = {
    id: string;
    /** Index into RECAL_GROUP_LABELS, drives the segmented progress bar. */
    group: number;
    eyebrow: string;
    title: string;
    subtitle?: string;
    /** Read-only lines shown above the fields (their tracked adherence, what is on file). */
    summary?: string[];
    notice?: string;
    fields: RecalField[];
};

export const RECAL_GROUP_LABELS = ['Safety', 'Your month', 'Body check', 'Lifestyle', 'Your plan'] as const;

const COMPARE = ['Noticeably better', 'Slightly better', 'No real change'];
const FOLLOWED = ['Yes, closely', 'Somewhat', 'Not really'];

export const NO_CHANGE = 'No change';
const CHANGE_DIAGNOSIS = 'New medical diagnosis (please specify)';
const CHANGE_RX = 'New prescription medication';
const CHANGE_OTC = 'New OTC medicine or supplement';
const CHANGE_NONE = 'None — no changes';

export const GOALS_SAME = 'Yes, still the same';
export const GOALS_UPDATE = 'No — let me update';
export const CONDITIONS_OK = 'Yes, this is accurate';
export const CONDITIONS_EDIT = 'Edit / Add something';

export const isFemale = (gender: string | null | undefined) => (gender ?? '').trim().toLowerCase() === 'female';

const goalsLine = (g: RecalGoals | null): string | null => {
    if (!g) return null;
    const parts: string[] = [];
    if (g.primary_goals?.length) parts.push(`Primary: ${g.primary_goals.join(', ')}`);
    if (g.secondary_goals?.length) parts.push(`Secondary: ${g.secondary_goals.join(', ')}`);
    return parts.length ? parts.join(' · ') : null;
};

/** The ordered screens for this person. Screens that do not apply to them are left out. */
export function buildRecalibrationSteps(ctx: RecalContext): RecalStep[] {
    const month = `Month ${ctx.cycleNumber}`;
    const female = isFemale(ctx.gender);
    const steps: RecalStep[] = [];

    if (female) {
        steps.push({
            id: 'pregnancy',
            group: 0,
            eyebrow: 'Safety check',
            title: 'Any change to pregnancy or breastfeeding since your last check-in?',
            fields: [
                {
                    kind: 'single',
                    id: 'pregnancyStatusChange',
                    options: [
                        NO_CHANGE,
                        'Yes — I am now pregnant',
                        'Yes — I am now breastfeeding',
                        'Yes — no longer pregnant/breastfeeding',
                    ],
                },
            ],
        });
    }

    steps.push(
        {
            id: 'changes',
            group: 0,
            eyebrow: 'Safety check',
            title: 'Since your last check-in, has anything changed with your medical conditions or medications?',
            fields: [
                {
                    kind: 'multi',
                    id: 'changesSinceLastCheckin',
                    options: [CHANGE_DIAGNOSIS, CHANGE_RX, CHANGE_OTC, CHANGE_NONE],
                    noneOption: CHANGE_NONE,
                    details: [
                        {
                            id: 'newDiagnosedConditions',
                            label: 'What was the diagnosis?',
                            placeholder: 'e.g. Hypothyroidism, diagnosed last month',
                            when: { includesAny: [CHANGE_DIAGNOSIS] },
                            required: true,
                        },
                        {
                            id: 'newExternalSupplementsOrMeds',
                            label: 'Which medicine or supplement, and the dose if you know it?',
                            placeholder: 'e.g. Thyronorm 50mcg, once a day',
                            when: { includesAny: [CHANGE_RX, CHANGE_OTC] },
                            required: true,
                        },
                    ],
                },
            ],
        },
        {
            id: 'bloodThinner',
            group: 0,
            eyebrow: 'Safety check',
            title: 'Have you started any new blood-thinning medication in the last 30 days?',
            fields: [{ kind: 'single', id: 'newAnticoagulants', options: ['Yes', 'No'] }],
        },
        {
            id: 'allergy',
            group: 0,
            eyebrow: 'Safety check',
            title: 'Any allergic reaction since starting your kit?',
            fields: [
                {
                    kind: 'single',
                    id: 'newAllergicReaction',
                    options: ['Yes', 'No'],
                    detail: {
                        id: 'newAllergicReactionDetails',
                        label: 'What happened?',
                        placeholder: 'Tell us what you noticed and when',
                        when: { equals: 'Yes' },
                        required: true,
                    },
                },
            ],
        },
        {
            id: 'goals',
            group: 0,
            eyebrow: 'Your goals',
            title: 'Are your primary and secondary goals still the same?',
            summary: goalsLine(ctx.goals) ? [goalsLine(ctx.goals)!] : undefined,
            fields: [
                { kind: 'single', id: 'goalsUnchanged', options: [GOALS_SAME, GOALS_UPDATE] },
                { kind: 'goals', id: 'goals', showIf: { id: 'goalsUnchanged', equals: GOALS_UPDATE } },
            ],
        },
    );

    const adherenceSummary = ctx.adherence
        ? [
              `Here's how Month ${ctx.cycleNumber - 1} went, ${ctx.firstName}: you took your sachets on ${ctx.adherence.daysTaken}/${ctx.adherence.totalDays} days (${ctx.adherence.pct}%).`,
          ]
        : undefined;

    steps.push(
        {
            id: 'adherence',
            group: 1,
            eyebrow: `Month ${ctx.cycleNumber - 1} in review`,
            title: 'Over the last 30 days, roughly how many days did you take your full sachet as directed?',
            summary: adherenceSummary,
            fields: [
                {
                    kind: 'single',
                    id: 'selfReportedAdherenceDays',
                    options: [
                        'All or nearly all (27–30 days)',
                        'Most days (20–26 days)',
                        'About half (14–19 days)',
                        'Occasionally (6–13 days)',
                        'Rarely (0–5 days)',
                    ],
                },
            ],
        },
        {
            id: 'progress',
            group: 1,
            eyebrow: 'Progress',
            title: 'How did this month go for you?',
            fields: [
                {
                    kind: 'text',
                    id: 'specificWinsFreeText',
                    label: 'Any specific wins you noticed this month?',
                    placeholder: 'Anything that got better, however small',
                    optional: true,
                },
                {
                    kind: 'text',
                    id: 'specificConcernsFreeText',
                    label: 'Anything that felt worse or concerned you?',
                    placeholder: 'Tell us so our doctors can look at it',
                    optional: true,
                },
            ],
        },
        {
            id: 'energy',
            group: 2,
            eyebrow: 'Energy',
            title: 'How are your energy levels compared to before?',
            fields: [
                { kind: 'single', id: 'energyLevel', label: 'Energy through the day', options: COMPARE },
                { kind: 'single', id: 'middayCrash', label: 'Mid-day energy crashes', options: COMPARE },
                { kind: 'single', id: 'wakeRefreshed', label: 'Waking up refreshed', options: COMPARE },
                { kind: 'single', id: 'brainFog', label: 'Brain fog', options: COMPARE },
            ],
        },
        {
            id: 'sleep',
            group: 2,
            eyebrow: 'Sleep',
            title: 'How has your sleep been?',
            fields: [
                {
                    kind: 'single',
                    id: 'sleepHours',
                    label: 'How many hours you sleep',
                    options: ['Less than 5 hours', '5 to 7 hours', 'More than 7 hours'],
                },
                { kind: 'single', id: 'sleepQuality', label: 'Sleep quality', options: COMPARE },
                { kind: 'single', id: 'troubleFallingAsleep', label: 'Falling asleep', options: COMPARE },
                { kind: 'single', id: 'nightAwakenings', label: 'Waking up at night', options: COMPARE },
            ],
        },
    );

    if (ctx.showStressQuestion) {
        const named = ctx.stressSupplementName?.trim() || 'your stress-support supplement';
        steps.push({
            id: 'stress',
            group: 2,
            eyebrow: 'Stress',
            title: `Since you've been taking ${named} for a month, do you notice any difference in your mental exhaustion?`,
            fields: [{ kind: 'single', id: 'mentalExhaustion', options: COMPARE }],
        });
    }

    steps.push({
        id: 'gut',
        group: 2,
        eyebrow: 'Gut',
        title: "How's your gut been?",
        fields: [
            { kind: 'single', id: 'bloating', label: 'Bloating after meals', options: COMPARE },
            { kind: 'single', id: 'acidity', label: 'Acidity / acid reflux', options: ['Never', 'Sometimes', 'Often'] },
            { kind: 'single', id: 'bowelRegularity', label: 'Bowel movements', options: COMPARE },
        ],
    });

    if (female) {
        steps.push({
            id: 'cycle',
            group: 3,
            eyebrow: 'Hormonal health',
            title: 'Any change in cycle regularity since starting your kit?',
            fields: [
                { kind: 'single', id: 'cycleChangeSinceKit', options: ['Improved', 'Same', 'Worse', 'Not applicable'] },
            ],
        });
    }

    const onFileLines = [
        ctx.onFile.conditions.length ? `Conditions: ${ctx.onFile.conditions.join(', ')}` : 'Conditions: none on file',
        ctx.onFile.medications.length ? `Medications: ${ctx.onFile.medications.join(', ')}` : 'Medications: none on file',
        ctx.onFile.supplements.length ? `Other supplements: ${ctx.onFile.supplements.join(', ')}` : null,
    ].filter((l): l is string => l !== null);

    steps.push(
        {
            id: 'lifestyle',
            group: 3,
            eyebrow: 'Diet & exercise',
            title: 'Have you made any dietary or exercise changes because of your Uveraa plan?',
            subtitle: 'For example protein or fibre guidance, or the activity suggestions.',
            fields: [
                { kind: 'single', id: 'dietaryGuidanceAdherence', label: 'Dietary changes', options: FOLLOWED },
                { kind: 'single', id: 'exerciseGuidanceAdherence', label: 'Exercise changes', options: FOLLOWED },
            ],
        },
        {
            id: 'conditions',
            group: 4,
            eyebrow: 'Your health profile',
            title: 'Confirm your current conditions and medications are accurately reflected below.',
            summary: onFileLines,
            fields: [
                {
                    kind: 'single',
                    id: 'conditionsConfirmed',
                    options: [CONDITIONS_OK, CONDITIONS_EDIT],
                    detail: {
                        id: 'conditionsCorrection',
                        label: 'What should we correct or add?',
                        placeholder: 'Tell us what is missing or wrong',
                        when: { equals: CONDITIONS_EDIT },
                        required: true,
                    },
                },
            ],
        },
        {
            id: 'retest',
            group: 4,
            eyebrow: 'Blood work',
            title: `Do you want to re-do your blood test before ${month}?`,
            subtitle: 'Uveraa recommends a blood re-evaluation after 3 months on an active plan.',
            notice: ctx.hasBiotin
                ? 'Your kit contains biotin. If you book a test, pause it for 3 days before the draw so it does not skew the results.'
                : undefined,
            fields: [{ kind: 'single', id: 'retestCompleted', options: ['Upload Blood Report', 'Schedule Blood Test', 'No'] }],
        },
        {
            id: 'final',
            group: 4,
            eyebrow: 'Last one',
            title: `Anything we should know before we finalize your ${month} plan?`,
            fields: [
                {
                    kind: 'text',
                    id: 'renewalFreeText',
                    placeholder: 'Anything at all — travel, a new routine, a worry',
                    optional: true,
                },
            ],
        },
    );

    return steps;
}

// ─── Answers ──────────────────────────────────────────────────────────────────────────────

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
const asStringArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function matches(showIf: ShowIf | undefined, answers: RecalAnswers): boolean {
    if (!showIf) return true;
    const a = answers[showIf.id];
    if (showIf.equals !== undefined) return a === showIf.equals;
    if (showIf.includes !== undefined) return asStringArray(a).includes(showIf.includes);
    if (showIf.includesAny) return asStringArray(a).some((x) => showIf.includesAny!.includes(x));
    return true;
}

export function detailVisible(detail: RecalDetail, answer: unknown): boolean {
    if (detail.when.equals !== undefined) return answer === detail.when.equals;
    if (detail.when.includesAny) return asStringArray(answer).some((x) => detail.when.includesAny!.includes(x));
    return false;
}

export function visibleFields(step: RecalStep, answers: RecalAnswers): RecalField[] {
    return step.fields.filter((f) => ('showIf' in f ? matches(f.showIf, answers) : true));
}

function fieldComplete(field: RecalField, answers: RecalAnswers): boolean {
    const v = answers[field.id];
    switch (field.kind) {
        case 'single': {
            if (!field.options.includes(asString(v))) return false;
            if (field.detail && detailVisible(field.detail, v) && field.detail.required) {
                return asString(answers[field.detail.id]).trim().length > 0;
            }
            return true;
        }
        case 'multi': {
            const picked = asStringArray(v).filter((x) => field.options.includes(x));
            if (picked.length === 0) return false;
            return (field.details ?? []).every(
                (d) => !(detailVisible(d, picked) && d.required) || asString(answers[d.id]).trim().length > 0,
            );
        }
        case 'text':
            return field.optional || asString(v).trim().length > 0;
        case 'goals': {
            const g = v as Partial<RecalGoals> | undefined;
            return Array.isArray(g?.primary_goals) && g!.primary_goals!.length > 0;
        }
    }
}

export function isRecalStepComplete(step: RecalStep, answers: RecalAnswers): boolean {
    return visibleFields(step, answers).every((f) => fieldComplete(f, answers));
}

export function firstIncompleteStep(steps: RecalStep[], answers: RecalAnswers): number {
    const i = steps.findIndex((s) => !isRecalStepComplete(s, answers));
    return i === -1 ? steps.length : i;
}

/**
 * Keep only answers the questionnaire can have produced: known field ids, in their allowed shapes,
 * and not the detail text of a branch that is no longer open. Anything else a client sends is dropped.
 */
export function sanitizeRecalAnswers(steps: RecalStep[], raw: unknown): RecalAnswers {
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const out: RecalAnswers = {};
    const clip = (s: string) => s.slice(0, 2000);

    for (const step of steps) {
        for (const field of step.fields) {
            const v = input[field.id];
            if (field.kind === 'single') {
                if (field.options.includes(asString(v))) out[field.id] = v;
                if (field.detail && detailVisible(field.detail, out[field.id])) {
                    const t = asString(input[field.detail.id]);
                    if (t.trim()) out[field.detail.id] = clip(t);
                }
            } else if (field.kind === 'multi') {
                const picked = asStringArray(v).filter((x) => field.options.includes(x));
                const cleaned =
                    field.noneOption && picked.includes(field.noneOption) ? [field.noneOption] : [...new Set(picked)];
                if (cleaned.length) out[field.id] = cleaned;
                for (const d of field.details ?? []) {
                    const t = asString(input[d.id]);
                    if (t.trim() && detailVisible(d, cleaned)) out[d.id] = clip(t);
                }
            } else if (field.kind === 'text') {
                const t = asString(v);
                if (t.trim()) out[field.id] = clip(t);
            } else if (field.kind === 'goals') {
                const g = v as Partial<RecalGoals> | undefined;
                if (g && Array.isArray(g.primary_goals)) {
                    out[field.id] = {
                        primary_goals: asStringArray(g.primary_goals).slice(0, 2),
                        secondary_goals: asStringArray(g.secondary_goals).slice(0, 6),
                    };
                }
            }
        }
    }
    // A goals field that is hidden must not leave a stale value behind.
    if (out.goalsUnchanged !== GOALS_UPDATE) delete out.goals;
    return out;
}
