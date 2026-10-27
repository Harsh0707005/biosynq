/**
 * Where "Continue my journey" goes. The landing page once sent package buyers to the old funnel.
 *
 * Paid buyers go to /plan/order, never /plan/thank-you-spb: that page is the one-time
 * payment-success page and reaching it is what reports a sale to Meta.
 */
import { resolveJourneyPath } from '@/lib/journey/resolveJourneyPath';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};
const p = (d: Parameters<typeof resolveJourneyPath>[0]) => resolveJourneyPath(d).path;
const PART1_MARKER = { __lifestyle_progress__: { completed: true, part: 1, stepKey: 'q:takingSupplements' }, height: {} };

t('nothing started goes to /start', p({}) === '/start');
t('no data at all goes to /start', p(null) === '/start');
t('released plan goes to the dashboard', p({ allowsDashboard: true, bloodStep: { paid: true } }) === '/dashboard');
t('a mid-first-half visitor resumes the quiz', p({ quizResponses: { height: {}, __lifestyle_progress__: { stepKey: 'q:weight' } } }) === '/quiz');
t('first half done, unpaid, goes to the package page', p({ hasCompletedQuizPart1: true, quizResponses: PART1_MARKER }) === '/plan');
t('first half done by marker alone also does', p({ quizResponses: PART1_MARKER }) === '/plan');
t('paid goes to the order page', p({ bloodStep: { paid: true }, hasCompletedQuizPart1: true }) === '/plan/order');
t('paid with blood work scheduled still does, not the old funnel', p({ bloodStep: { paid: true }, hasCompletedQuizPart1: true, bloodTest: { isCompleted: true }, quizResponses: PART1_MARKER }) === '/plan/order');
t('paid with no answers still does', p({ bloodStep: { paid: true } }) === '/plan/order');
// The reported bug: answering the first half now produces a preliminary report, so "has a report"
// stopped meaning "finished". It sent a buyer-to-be who had just answered to the old booking page.
t('first half done with a preliminary report still goes to /plan', p({ hasCompletedQuizPart1: true, quizSubmitted: true, hasPrimaryReport: true, quizResponses: PART1_MARKER }) === '/plan');
t('a report alone, no answers flags, never reaches an old funnel page', !p({ quizSubmitted: true }).startsWith('/funnel'));
t('legacy single-part finish (marker, no part) goes to the package page', p({ quizSubmitted: true, quizResponses: { __lifestyle_progress__: { completed: true }, a: 1 } }) === '/plan');
t('legacy with blood work, unpaid, still goes to the package page', p({ quizSubmitted: true, bloodLab: { locked: true }, hasCompletedQuizPart1: true }) === '/plan');
console.log(fail === 0 ? '\nALL JOURNEY PATH TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
