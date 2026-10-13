/**
 * What a submitted recalibration means for the plan: the safety gates the questionnaire sheet
 * defines, the answers laid over the original questionnaire so the existing engines see the change,
 * and the block of context handed to the plan and IPD generators.
 */
import {
    CONDITIONS_EDIT,
    GOALS_UPDATE,
    type RecalAnswers,
    type RecalContext,
    type RecalGoals,
} from './questions';

export type RecalFlag = {
    code: string;
    /** block = no supplement plan this cycle · review = clinician must look before release · info = context only */
    severity: 'block' | 'review' | 'info';
    message: string;
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Mid-point of each self-report band as a percentage of a 30-day month. */
const SELF_REPORT_PCT: Array<[prefix: string, pct: number]> = [
    ['All or nearly all', 95],
    ['Most days', 77],
    ['About half', 55],
    ['Occasionally', 32],
    ['Rarely', 8],
];

export const selfReportedPct = (answer: string): number | null =>
    SELF_REPORT_PCT.find(([prefix]) => answer.startsWith(prefix))?.[1] ?? null;

export function deriveRecalibrationFlags(answers: RecalAnswers, ctx?: Pick<RecalContext, 'adherence' | 'hasBiotin'>): RecalFlag[] {
    const flags: RecalFlag[] = [];
    const changes = arr(answers.changesSinceLastCheckin);
    const pregnancy = str(answers.pregnancyStatusChange);

    if (pregnancy.startsWith('Yes — I am now')) {
        flags.push({
            code: 'pregnancy_or_breastfeeding',
            severity: 'block',
            message:
                'Now pregnant or breastfeeding. No supplement plan this cycle: lifestyle-only report, escalate to the clinical team.',
        });
    }

    if (changes.some((c) => c.startsWith('New medical diagnosis'))) {
        const text = str(answers.newDiagnosedConditions);
        const heavy = /kidney|ckd|renal|liver|nafld|fatty/i.test(text);
        flags.push({
            code: 'new_diagnosis',
            severity: 'review',
            message: `New diagnosis reported: "${text}". Re-run the condition checks${
                heavy ? ' — kidney or liver involvement, so Escalation / Liver Support Mode applies as at onboarding' : ''
            }.`,
        });
    }
    if (changes.some((c) => c === 'New prescription medication' || c === 'New OTC medicine or supplement')) {
        flags.push({
            code: 'new_medication',
            severity: 'review',
            message: `New medicine or supplement reported: "${str(answers.newExternalSupplementsOrMeds)}". Re-run the drug–supplement interaction check.`,
        });
    }
    if (str(answers.newAnticoagulants) === 'Yes') {
        flags.push({
            code: 'new_anticoagulant',
            severity: 'review',
            message:
                'Started a blood thinner this month. Anticoagulant Mode applies: doctor override needed before Omega-3, Curcumin or K2 stay in the stack.',
        });
    }
    if (str(answers.newAllergicReaction) === 'Yes') {
        flags.push({
            code: 'allergic_reaction',
            severity: 'review',
            message: `Allergic reaction since starting the kit: "${str(answers.newAllergicReactionDetails)}". Clinical review before the stack is finalized, whatever the severity.`,
        });
    }
    if (str(answers.specificConcernsFreeText).trim()) {
        flags.push({
            code: 'concern_raised',
            severity: 'review',
            message: `Concern raised: "${str(answers.specificConcernsFreeText).trim()}".`,
        });
    }
    if (str(answers.conditionsConfirmed) === CONDITIONS_EDIT) {
        flags.push({
            code: 'conditions_correction',
            severity: 'review',
            message: `Says the conditions or medications on file need correcting: "${str(answers.conditionsCorrection)}".`,
        });
    }

    const reported = selfReportedPct(str(answers.selfReportedAdherenceDays));
    if (reported != null && ctx?.adherence && Math.abs(reported - ctx.adherence.pct) > 15) {
        flags.push({
            code: 'adherence_mismatch',
            severity: 'info',
            message: `Says they took the kit about ${reported}% of days; the tracker shows ${ctx.adherence.pct}%. Worth a support touchpoint.`,
        });
    }
    const retest = str(answers.retestCompleted);
    if (ctx?.hasBiotin && (retest === 'Upload Blood Report' || retest === 'Schedule Blood Test')) {
        flags.push({
            code: 'biotin_pause',
            severity: 'info',
            message: 'Biotin is in the stack and a blood test is planned: remind them to pause it for 3 days before the draw.',
        });
    }
    if (str(answers.goalsUnchanged) === GOALS_UPDATE) {
        flags.push({ code: 'goals_changed', severity: 'info', message: 'Updated their primary or secondary goals.' });
    }
    if (str(answers.exerciseGuidanceAdherence)) {
        flags.push({
            code: 'exercise_unscored',
            severity: 'info',
            message: 'Exercise adherence is recorded but carries no scoring weight yet.',
        });
    }
    return flags;
}

/**
 * The original questionnaire with this month's changes laid over it, so engines that read the
 * onboarding fields (goals, pregnancy, blood thinners, diagnoses, supplements) see today's picture.
 */
export function applyRecalibrationOverlay(
    questionnaire: Record<string, unknown>,
    answers: RecalAnswers,
): Record<string, unknown> {
    const q: Record<string, unknown> = { ...questionnaire };

    if (str(answers.goalsUnchanged) === GOALS_UPDATE && answers.goals && typeof answers.goals === 'object') {
        q.goals = answers.goals as RecalGoals;
    }
    const pregnancy = str(answers.pregnancyStatusChange);
    if (pregnancy === 'Yes — I am now pregnant') q.pregnant = 'Yes';
    if (pregnancy === 'Yes — I am now breastfeeding') q.breastfeeding = 'Yes';
    if (pregnancy === 'Yes — no longer pregnant/breastfeeding') {
        q.pregnant = 'No';
        q.breastfeeding = 'No';
    }
    if (str(answers.newAnticoagulants) === 'Yes') {
        q.takingAnticoagulants = 'Yes — I take a blood-thinning medication';
    }

    const newDx = str(answers.newDiagnosedConditions).trim();
    if (newDx) {
        const existing = arr(q.diagnosedConditions).filter((c) => !/^none of/i.test(c));
        q.diagnosedConditions = existing.includes('Other') ? existing : [...existing, 'Other'];
        const prev = str(q.diagnosedOtherDetails).trim();
        q.diagnosedOtherDetails = prev ? `${prev}; ${newDx}` : newDx;
    }
    const newMeds = str(answers.newExternalSupplementsOrMeds).trim();
    if (newMeds) {
        q.takingSupplements = 'Yes';
        const prev = str(q.currentSupplementsOtherDetails).trim();
        q.currentSupplementsOtherDetails = prev ? `${prev}; ${newMeds}` : newMeds;
    }
    return q;
}

/** The block the plan, stack and IPD generators read to understand what changed since last month. */
export function buildRecalibrationSnapshot(input: {
    cycleNumber: number;
    answers: RecalAnswers;
    ctx: RecalContext;
    flags: RecalFlag[];
    previousStack: unknown;
}) {
    return {
        note:
            `This is the Month ${input.cycleNumber} recalibration. The person has completed a full kit. ` +
            'Their onboarding answers elsewhere in this questionnaire are the baseline; the answers below are ' +
            'how they changed over the last month and supersede the baseline where they conflict. ' +
            'Option wording such as "Noticeably better" is relative to the baseline.',
        cycleNumber: input.cycleNumber,
        previousMonthAdherence: input.ctx.adherence,
        previousStack: input.previousStack,
        answers: input.answers,
        flags: input.flags,
        blocksSupplementPlan: input.flags.some((f) => f.severity === 'block'),
    };
}
