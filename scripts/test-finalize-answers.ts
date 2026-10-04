/**
 * What a finished questionnaire is scored from.
 *
 * Part 1 is answered days before Part 2, in another session, so the only place both halves exist
 * together is the saved rows. Scoring the browser's idea of "the responses" would have scored
 * the 40% alone.
 */
import { buildFinalizeAnswers } from '@/lib/quiz/finalizeQuestionnaire';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const PART1 = [
    { questionId: 'energyLevel', answer: 'Low' },
    { questionId: 'sleepHours', answer: '5-6' },
    { questionId: '__lifestyle_progress__', answer: { completed: true, part: 1 } },
];
const PART2 = [
    { questionId: 'takingSupplements', answer: 'No' },
    { questionId: '__lifestyle_progress_part2__', answer: { completed: true, part: 2 } },
];

const both = buildFinalizeAnswers({ quizResponses: [...PART1, ...PART2] });
t('both halves are scored together', both.energyLevel === 'Low' && both.takingSupplements === 'No');
t('the part 1 progress row is not an answer', !('__lifestyle_progress__' in both));
t('nor the part 2 one', !('__lifestyle_progress_part2__' in both));
t('only the real answers are left', Object.keys(both).length === 3, Object.keys(both).join(','));

// Prefilled profile fields were never questions, so they arrive from the account.
const withProfile = buildFinalizeAnswers({
    quizResponses: PART1,
    profile: { name: 'Utkarsh', age: 31, gender: 'Male' },
});
t('name comes from the account', withProfile.name === 'Utkarsh');
t('age too', withProfile.age === 31);
t('and gender', withProfile.gender === 'Male');

const answeredGender = buildFinalizeAnswers({
    quizResponses: [...PART1, { questionId: 'gender', answer: 'Female' }],
    profile: { gender: 'Male' },
});
t('an answered question beats the account field', answeredGender.gender === 'Female');

// /start collects a few things before the questionnaire proper.
const withStart = buildFinalizeAnswers({
    quizResponses: PART1,
    startAnswers: { city: 'Indore', primaryGoal: 'Energy', energyLevel: 'High' },
});
t('the /start city is carried in', withStart.city === 'Indore');
t('and the primary goal', withStart.primaryGoal === 'Energy');
t('but it never overwrites a saved answer', withStart.energyLevel === 'Low');

t('a malformed /start blob is ignored', Object.keys(
    buildFinalizeAnswers({ quizResponses: PART1, startAnswers: ['nope'] }),
).length === 2);

// Nothing answered must stay empty, so finalize can refuse rather than score a blank.
t('progress rows alone count as nothing answered', Object.keys(
    buildFinalizeAnswers({
        quizResponses: [PART1[2]],
        profile: { name: 'Nobody', age: 20, gender: 'Male' },
        startAnswers: { city: 'Indore' },
    }),
).length === 0);
t('no rows at all is nothing answered', Object.keys(buildFinalizeAnswers({ quizResponses: [] })).length === 0);

console.log(fail === 0 ? '\nALL FINALIZE ANSWER TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
