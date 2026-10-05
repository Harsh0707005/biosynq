/** Where "Continue my journey" goes. The landing page once sent package buyers to the old funnel. */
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
t('paid goes to the thank-you page', p({ bloodStep: { paid: true }, hasCompletedQuizPart1: true }) === '/plan/thank-you-spb');
t('paid with blood work scheduled still does, not the old funnel', p({ bloodStep: { paid: true }, hasCompletedQuizPart1: true, bloodTest: { isCompleted: true }, quizResponses: PART1_MARKER }) === '/plan/thank-you-spb');
t('paid with no answers still does', p({ bloodStep: { paid: true } }) === '/plan/thank-you-spb');
t('legacy completed quiz without blood work keeps the old funnel', p({ quizSubmitted: true }) === '/funnel/blood-report');
t('legacy with blood work goes to the 48h page', p({ quizSubmitted: true, bloodLab: { locked: true } }) === '/funnel/48h');
t('a finished legacy marker (no part) is not mistaken for the first half', p({ quizResponses: { __lifestyle_progress__: { completed: true }, a: 1 } }) === '/funnel/blood-report');
console.log(fail === 0 ? '\nALL JOURNEY PATH TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
