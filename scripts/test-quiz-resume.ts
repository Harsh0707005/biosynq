/**
 * Where a returning visitor lands.
 *
 * The quiz saves a position marker as it goes, and trusting it alone put people back on question
 * one: the marker can be stale, or name a question a later edit removed. One user answered 29
 * questions and finished the first half with a marker still pointing at the second question.
 */
import { getQuizScreensForPart } from '@/lib/quiz/quizParts';
import {
    buildQuizSteps,
    firstUnansweredStepIndex,
    isQuestionAnswered,
    questionStepKey,
    resolveResumeIndex,
} from '@/lib/quiz/questionSteps';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const skip = (id: string) => ['whatsapp', 'goals', 'name', 'age', 'gender'].includes(id);
const steps = buildQuizSteps(getQuizScreensForPart(1), {}, skip);
const keyAt = (i: number) => steps[i].key;
const questionIds = steps.filter((s) => s.kind === 'question').map((s) => s.question.id);

// Answers good enough for the real question types in the first half.
const ANSWER_BY_ID: Record<string, unknown> = {
    height: { value: '175', unit: 'cm', heightInCm: '175' },
    waist_cm: { value: '32', unit: 'in', waistInCm: '81' },
    weight: 72,
};
const answersUpTo = (count: number): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const id of questionIds.slice(0, count)) out[id] = ANSWER_BY_ID[id] ?? 'Yes';
    return out;
};

t('the first half has questions to resume into', questionIds.length > 10, String(questionIds.length));

// ---- nothing answered ----
const fresh = resolveResumeIndex(steps, {}, null, null);
t('a brand new visitor starts on the welcome screen', steps[fresh].kind === 'intro' && fresh === 0);

// ---- part way through, no marker at all ----
const eight = answersUpTo(8);
const noMarker = resolveResumeIndex(steps, eight, null, null);
t('with no marker, resume is the first unanswered question', keyAt(noMarker) === questionStepKey(questionIds[8]));

// ---- the reported bug: a marker left behind at the second question ----
const stale = resolveResumeIndex(steps, eight, questionStepKey(questionIds[0]), 0);
t('a stale marker does not drag them back to the start', keyAt(stale) === questionStepKey(questionIds[8]));

// ---- a marker naming a question that no longer exists ----
const gone = resolveResumeIndex(steps, eight, 'q:aQuestionThatWasRemoved', null);
t('a marker for a deleted question still resumes correctly', keyAt(gone) === questionStepKey(questionIds[8]));

// ---- everything answered: the marker decides ----
const all = answersUpTo(questionIds.length);
t('nothing is pending once every question is answered', firstUnansweredStepIndex(steps, all) === -1);
const markedMiddle = resolveResumeIndex(steps, all, questionStepKey(questionIds[3]), null);
t('a fully answered quiz honours the marker', keyAt(markedMiddle) === questionStepKey(questionIds[3]));
const markedNone = resolveResumeIndex(steps, all, null, null);
t('and falls back to the start when there is no marker', markedNone === 0);

// ---- a gap in the middle, which is what an edited answer leaves ----
const withGap = { ...all };
delete withGap[questionIds[5]];
const gap = resolveResumeIndex(steps, withGap, questionStepKey(questionIds[20]), null);
t('a question emptied later is what they land on', keyAt(gap) === questionStepKey(questionIds[5]));

// ---- part way through, an intro is never the resume target ----
t('resume never lands on a section intro once started', steps[resolveResumeIndex(steps, eight, null, null)].kind === 'question');

// ---- optional questions must not trap anyone ----
t('an optional question counts as answered', isQuestionAnswered({ id: 'x', question: 'x?', type: 'text', optional: true }, {}));
t('a required text question does not', !isQuestionAnswered({ id: 'x', question: 'x?', type: 'text' }, {}));
t('nor one holding only whitespace', !isQuestionAnswered({ id: 'x', question: 'x?', type: 'text' }, { x: '   ' }));
t('an empty multi-select is unanswered', !isQuestionAnswered({ id: 'x', question: 'x?', type: 'multi' }, { x: [] }));
t('a chosen multi-select is answered', isQuestionAnswered({ id: 'x', question: 'x?', type: 'multi' }, { x: ['A'] }));
t('a height with no unit is unanswered', !isQuestionAnswered({ id: 'x', question: 'x?', type: 'height' }, { x: { value: '170' } }));
t('a complete height is answered', isQuestionAnswered({ id: 'x', question: 'x?', type: 'height' }, { x: { value: '170', unit: 'cm' } }));

// ---- an empty step list must not throw ----
t('an empty quiz resolves to zero', resolveResumeIndex([], {}, 'q:height', 3) === 0);

console.log(fail === 0 ? '\nALL QUIZ RESUME TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
