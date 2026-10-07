/**
 * One-question-per-page flow: the step list must ask exactly the same questions the
 * screen-based quiz asked, in the same order, and stay put when a follow-up appears.
 */
import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import { getQuizScreensForPart } from '@/lib/quiz/quizParts';
import {
    buildQuizSteps,
    resolveStepIndex,
    questionProgress,
    questionStepKey,
    isQuestionVisible,
    adaptQuestion,
} from '@/lib/quiz/questionSteps';
import type { QuizQuestion } from '@/lib/types/quiz';
import { isQuestionForGender, optionsForGender } from '@/lib/quiz/questionAudience';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

// ---- Reference: the conditional logic as it was inline in app/quiz/page.tsx, plus the one rule
// added since: a question or option meant for the other gender is never shown (see
// lib/quiz/questionAudience.ts, tested on its own in test-question-audience.ts). ----
type R = Record<string, unknown>;
type Cond = { dependsOn: string; value: unknown };
const NONE_VALUES = ['None of the above', 'None of these'];
function oldSpecial(sentinel: string, dv: unknown): boolean {
    if (!Array.isArray(dv) || dv.length === 0) return false;
    const vs = dv as string[];
    if (sentinel === '__any_stress__') return vs.some((v) => !NONE_VALUES.includes(v));
    if (sentinel === '__any_concern__') return vs.some((v) => !NONE_VALUES.includes(v));
    if (sentinel === '__includes_other__') return vs.includes('Other');
    if (sentinel === '__any_condition__') return vs.some((v) => !NONE_VALUES.includes(v) && v !== 'Other');
    return false;
}
function oldVisible(question: QuizQuestion, responses: R): boolean {
    if (!isQuestionForGender(question.id, responses.gender)) return false;
    if (!question.conditional) return true;
    const { dependsOn, value } = question.conditional as Cond;
    const dependentValue = responses[dependsOn];
    if (typeof value === 'string' && value.startsWith('__')) return oldSpecial(value, dependentValue);
    if (Array.isArray(value)) {
        if (Array.isArray(dependentValue)) return (dependentValue as string[]).some((v) => value.includes(v));
        return value.includes(dependentValue);
    }
    if (Array.isArray(dependentValue)) return dependentValue.includes(value);
    if (question.id === 'medicationDetails') {
        const hasAnyCondition = oldSpecial('__any_condition__', responses.diagnosedConditions);
        return hasAnyCondition && dependentValue === value;
    }
    return dependentValue === value;
}
function oldAdapt(q: QuizQuestion, r: R): QuizQuestion {
    if (q.id === 'diagnosedConditions' && q.options) {
        return { ...q, options: optionsForGender(q.id, q.options, r.gender) };
    }
    if (q.id === 'breakoutTiming' && r.gender !== 'Female' && q.options) {
        return { ...q, options: q.options.filter((o) => o !== 'Around menstrual cycle') };
    }
    return q;
}

// ---- Randomised answers drawn from each question's real options ----
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
function randomResponses(): R {
    const r: R = {};
    for (const s of QUIZ_SCREENS) {
        for (const q of s.questions) {
            if (rand() < 0.15) continue; // leave some unanswered
            if (q.type === 'single' && q.options?.length) r[q.id] = pick(q.options);
            else if (q.type === 'multi' && q.options?.length) {
                const n = 1 + Math.floor(rand() * Math.min(3, q.options.length));
                r[q.id] = [...new Set(Array.from({ length: n }, () => pick(q.options!)))];
            } else if (q.type === 'text') r[q.id] = 'x';
            else if (q.type === 'number') r[q.id] = 30;
        }
    }
    return r;
}

// 1. Parity across 500 random answer sets, both parts.
let parityMismatches = 0;
let firstMismatch = '';
for (let i = 0; i < 500; i++) {
    const r = randomResponses();
    for (const part of [1, 2] as const) {
        const screens = getQuizScreensForPart(part);
        const oldIds = screens.flatMap((s) => s.questions.filter((q) => oldVisible(q, r)).map((q) => oldAdapt(q, r)))
            .map((q) => `${q.id}:${(q.options ?? []).length}`);
        const newIds = buildQuizSteps(screens, r)
            .filter((s) => s.kind === 'question')
            .map((s) => (s.kind === 'question' ? `${s.question.id}:${(s.question.options ?? []).length}` : ''));
        if (JSON.stringify(oldIds) !== JSON.stringify(newIds)) {
            parityMismatches++;
            if (!firstMismatch) firstMismatch = `part ${part}: old=${oldIds.length} new=${newIds.length}`;
        }
        for (const s of screens) for (const q of s.questions) {
            if (isQuestionVisible(q, r) !== oldVisible(q, r)) parityMismatches++;
            if (JSON.stringify(adaptQuestion(q, r)) !== JSON.stringify(oldAdapt(q, r))) parityMismatches++;
        }
    }
}
t('same questions, same order, same options as the old quiz (500 random answer sets)', parityMismatches === 0, firstMismatch);

// 2. Structure.
const p1 = buildQuizSteps(getQuizScreensForPart(1), {});
const intros = p1.filter((s) => s.kind === 'intro');
t('at most one intro per master group', intros.length <= 6 && new Set(intros.map((s) => s.key)).size === intros.length, `${intros.length}`);
t('flow opens on an intro', p1[0]?.kind === 'intro');
t('every intro is followed by a question', intros.every((s) => p1[p1.indexOf(s) + 1]?.kind === 'question'));
t('question keys are unique', new Set(p1.map((s) => s.key)).size === p1.length);

// 3. Skips.
const skipped = buildQuizSteps(getQuizScreensForPart(1), {}, (id) => id === 'goals' || id === 'whatsapp');
t('skipped questions are not asked', !skipped.some((s) => s.kind === 'question' && (s.question.id === 'goals' || s.question.id === 'whatsapp')));

// 4. A follow-up appearing must not move the person.
const conditionalQ = QUIZ_SCREENS.flatMap((s) => s.questions).find((q) => {
    const c = q.conditional as Cond | undefined;
    return typeof c?.value === 'string' && !c.value.startsWith('__');
});
if (conditionalQ) {
    const parentId = (conditionalQ.conditional as Cond).dependsOn;
    const trigger = (conditionalQ.conditional as Cond).value as string;
    const part = (conditionalQ.part ?? 1) as 1 | 2;
    const screens = getQuizScreensForPart(part);
    const before = buildQuizSteps(screens, {});
    const after = buildQuizSteps(screens, { [parentId]: trigger });
    const parentKey = questionStepKey(parentId);
    const parentBefore = resolveStepIndex(before, parentKey);
    const parentAfter = resolveStepIndex(after, parentKey);
    t(`answering "${parentId}" reveals "${conditionalQ.id}"`, after.some((s) => s.key === questionStepKey(conditionalQ.id)) && !before.some((s) => s.key === questionStepKey(conditionalQ.id)));
    t('the person stays on the question they answered', before[parentBefore]?.key === parentKey && after[parentAfter]?.key === parentKey);
    // Follow-ups sit where they were authored, which is not always straight after the
    // parent. What must hold is that they land ahead of the person: one that appeared
    // behind their current position would never be asked.
    const followUpIdx = after.findIndex((s) => s.key === questionStepKey(conditionalQ.id));
    t('and the new follow-up lands ahead of them, so it is still asked', followUpIdx > parentAfter, `follow-up at ${followUpIdx}, person at ${parentAfter}`);

    // Every conditional in both parts, not just the first one found.
    let behind = 0;
    let checked = 0;
    for (const part of [1, 2] as const) {
        const screens = getQuizScreensForPart(part);
        for (const s of screens) for (const q of s.questions) {
            const c = q.conditional as { dependsOn?: string; value?: unknown } | undefined;
            if (!c?.dependsOn || typeof c.value !== 'string' || c.value.startsWith('__')) continue;
            const withAnswer = buildQuizSteps(screens, { [c.dependsOn]: c.value });
            const parent = withAnswer.findIndex((st) => st.key === questionStepKey(c.dependsOn!));
            const child = withAnswer.findIndex((st) => st.key === questionStepKey(q.id));
            if (parent < 0 || child < 0) continue;
            checked++;
            if (child < parent) behind++;
        }
    }
    t(`no follow-up in either part appears behind its parent (${checked} checked)`, checked > 0 && behind === 0, `${behind} behind`);
} else {
    t('found a plain conditional question to exercise', false);
}

// 5. Resuming.
t('a missing key falls back to the saved screen', (() => {
    const idx = resolveStepIndex(p1, 'q:does_not_exist', 3);
    const s = p1[idx];
    return s?.kind === 'question' && s.screenIndex >= 3;
})());
t('no key and no screen starts at the beginning', resolveStepIndex(p1, null, null) === 0);

// 6. Progress counts questions only.
const pr = questionProgress(p1, p1.length);
t('progress ignores intro screens', pr.total === p1.filter((s) => s.kind === 'question').length && pr.percent === 100);

console.log(fail === 0 ? '\nALL QUIZ STEP TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
