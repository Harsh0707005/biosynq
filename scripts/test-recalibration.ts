/**
 * Checks the monthly recalibration questionnaire's logic: who is asked what, what counts as
 * answered, what a client cannot smuggle in, and which answers raise a safety flag.
 * Run: npx tsx scripts/test-recalibration.ts
 */
import assert from 'node:assert/strict';
import {
    CONDITIONS_EDIT,
    GOALS_SAME,
    GOALS_UPDATE,
    buildRecalibrationSteps,
    firstIncompleteStep,
    isRecalStepComplete,
    sanitizeRecalAnswers,
    type RecalContext,
} from '../lib/recalibration/questions';
import { applyRecalibrationOverlay, deriveRecalibrationFlags, selfReportedPct } from '../lib/recalibration/flags';

const base: RecalContext = {
    cycleNumber: 2,
    firstName: 'Asha',
    gender: 'Female',
    goals: { primary_goals: ['More energy'], secondary_goals: ['Better sleep'] },
    showStressQuestion: true,
    stressSupplementName: 'Ashwagandha — Stress Support',
    onFile: { conditions: ['PCOS'], medications: [], supplements: [] },
    adherence: { daysTaken: 18, totalDays: 21, pct: 86 },
    hasBiotin: true,
};
const ids = (ctx: RecalContext) => buildRecalibrationSteps(ctx).map((s) => s.id);

// Who is asked what
assert.ok(ids(base).includes('pregnancy') && ids(base).includes('cycle'), 'women get the pregnancy and cycle screens');
const man = { ...base, gender: 'Male' };
assert.ok(!ids(man).includes('pregnancy') && !ids(man).includes('cycle'), 'men do not');
assert.ok(!ids({ ...base, showStressQuestion: false }).includes('stress'), 'stress question only after reported stress');
const stress = buildRecalibrationSteps(base).find((s) => s.id === 'stress')!;
assert.match(stress.title, /Ashwagandha — Stress Support/, 'stress question names their supplement');
assert.match(
    buildRecalibrationSteps({ ...base, stressSupplementName: null }).find((s) => s.id === 'stress')!.title,
    /your stress-support supplement/,
    'falls back to a generic name',
);
const adherence = buildRecalibrationSteps(base).find((s) => s.id === 'adherence')!;
assert.match(adherence.summary![0]!, /18\/21 days \(86%\)/, 'shows their tracked month first');
assert.equal(buildRecalibrationSteps({ ...base, adherence: null }).find((s) => s.id === 'adherence')!.summary, undefined);
assert.match(buildRecalibrationSteps({ ...base, cycleNumber: 3 }).find((s) => s.id === 'final')!.title, /Month 3/, 'later months say so');

// Completeness
const steps = buildRecalibrationSteps(base);
const get = (id: string) => steps.find((s) => s.id === id)!;
assert.equal(isRecalStepComplete(get('allergy'), { newAllergicReaction: 'No' }), true);
assert.equal(isRecalStepComplete(get('allergy'), { newAllergicReaction: 'Yes' }), false, 'a reaction needs a description');
assert.equal(isRecalStepComplete(get('allergy'), { newAllergicReaction: 'Yes', newAllergicReactionDetails: 'hives' }), true);
assert.equal(isRecalStepComplete(get('goals'), { goalsUnchanged: GOALS_SAME }), true);
assert.equal(isRecalStepComplete(get('goals'), { goalsUnchanged: GOALS_UPDATE }), false, 'updating goals needs goals');
assert.equal(
    isRecalStepComplete(get('goals'), { goalsUnchanged: GOALS_UPDATE, goals: { primary_goals: ['Weight'], secondary_goals: [] } }),
    true,
);
assert.equal(isRecalStepComplete(get('progress'), {}), true, 'free text is optional');
assert.equal(isRecalStepComplete(get('energy'), { energyLevel: 'Noticeably better' }), false, 'every row must be answered');
assert.equal(
    isRecalStepComplete(get('changes'), { changesSinceLastCheckin: ['New prescription medication'] }),
    false,
    'a new medicine needs naming',
);
assert.equal(
    isRecalStepComplete(get('changes'), { changesSinceLastCheckin: ['None — no changes'] }),
    true,
);
assert.equal(isRecalStepComplete(get('conditions'), { conditionsConfirmed: CONDITIONS_EDIT }), false);
assert.equal(firstIncompleteStep(steps, {}), 0);

// Sanitising: unknown keys, wrong options, and hidden branches are dropped
const dirty = sanitizeRecalAnswers(steps, {
    pregnancyStatusChange: 'No change',
    newAnticoagulants: 'Maybe',
    evil: 'x',
    goalsUnchanged: GOALS_SAME,
    goals: { primary_goals: ['Sneaky'], secondary_goals: [] },
    newAllergicReaction: 'No',
    newAllergicReactionDetails: 'should vanish',
    changesSinceLastCheckin: ['None — no changes', 'New prescription medication'],
    newExternalSupplementsOrMeds: 'should vanish too',
});
assert.equal(dirty.evil, undefined);
assert.equal(dirty.newAnticoagulants, undefined, 'not one of the options');
assert.equal(dirty.goals, undefined, 'goals ignored while goals are unchanged');
assert.equal(dirty.newAllergicReactionDetails, undefined, 'detail of a closed branch is dropped');
assert.deepEqual(dirty.changesSinceLastCheckin, ['None — no changes'], 'none clears the rest');
assert.equal(dirty.newExternalSupplementsOrMeds, undefined);

// Flags
const codes = (a: Record<string, unknown>) => deriveRecalibrationFlags(a, base).map((f) => f.code);
assert.ok(codes({ pregnancyStatusChange: 'Yes — I am now pregnant' }).includes('pregnancy_or_breastfeeding'));
assert.equal(
    deriveRecalibrationFlags({ pregnancyStatusChange: 'Yes — I am now breastfeeding' }, base)[0]!.severity,
    'block',
);
assert.deepEqual(codes({ pregnancyStatusChange: 'Yes — no longer pregnant/breastfeeding' }), []);
assert.ok(codes({ newAnticoagulants: 'Yes' }).includes('new_anticoagulant'));
assert.ok(codes({ newAllergicReaction: 'Yes', newAllergicReactionDetails: 'rash' }).includes('allergic_reaction'));
assert.ok(codes({ specificConcernsFreeText: 'palpitations' }).includes('concern_raised'));
assert.ok(
    deriveRecalibrationFlags(
        { changesSinceLastCheckin: ['New medical diagnosis (please specify)'], newDiagnosedConditions: 'CKD stage 2' },
        base,
    )[0]!.message.includes('Liver Support'),
);
assert.ok(codes({ selfReportedAdherenceDays: 'Rarely (0–5 days)' }).includes('adherence_mismatch'), '8% vs 86% tracked');
assert.ok(!codes({ selfReportedAdherenceDays: 'Most days (20–26 days)' }).includes('adherence_mismatch'), '77% vs 86% is within 15');
assert.ok(codes({ retestCompleted: 'Schedule Blood Test' }).includes('biotin_pause'));
assert.equal(selfReportedPct('All or nearly all (27–30 days)'), 95);

// The overlay puts this month's changes on the onboarding answers
const o = applyRecalibrationOverlay(
    { goals: { primary_goals: ['A'], secondary_goals: [] }, diagnosedConditions: ['PCOS', 'None of the above'], pregnant: 'No' },
    {
        goalsUnchanged: GOALS_UPDATE,
        goals: { primary_goals: ['B'], secondary_goals: ['C'] },
        pregnancyStatusChange: 'Yes — I am now pregnant',
        newAnticoagulants: 'Yes',
        newDiagnosedConditions: 'Hypothyroidism',
        newExternalSupplementsOrMeds: 'Thyronorm 50mcg',
    },
);
assert.deepEqual(o.goals, { primary_goals: ['B'], secondary_goals: ['C'] });
assert.equal(o.pregnant, 'Yes');
assert.equal(o.takingAnticoagulants, 'Yes — I take a blood-thinning medication');
assert.deepEqual(o.diagnosedConditions, ['PCOS', 'Other']);
assert.equal(o.diagnosedOtherDetails, 'Hypothyroidism');
assert.equal(o.currentSupplementsOtherDetails, 'Thyronorm 50mcg');

console.log('recalibration: all checks passed');
