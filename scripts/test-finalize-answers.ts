/**
 * What a finished questionnaire is scored from.
 *
 * Part 1 is answered days before Part 2, in another session, so the only place both halves exist
 * together is the saved rows. Scoring the browser's idea of "the responses" would have scored
 * the 40% alone.
 */
import { buildFinalizeAnswers, decideFinalizeAction } from '@/lib/quiz/finalizeQuestionnaire';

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

// ---- when there is something new to score, and from how much ----
const decide = (over: Partial<Parameters<typeof decideFinalizeAction>[0]>) =>
    decideFinalizeAction({
        hasCompletedQuizPart1: false,
        hasCompletedQuizPart2: false,
        hasCompletedQuiz: false,
        scoredStage: null,
        latestIpdState: null,
        ...over,
    });

console.log('');
const nothing = decide({});
t('nobody is scored off less than half a questionnaire', !nothing.score && nothing.reason === 'incomplete');

const first = decide({ hasCompletedQuizPart1: true });
t('the first half alone is scored, as stage 1', first.score && first.stage === 1);
t('and it is not a regeneration', first.score && first.regenerated === false);

const firstAgain = decide({ hasCompletedQuizPart1: true, scoredStage: 1, latestIpdState: 'STACK_GENERATED' });
t('the same half twice does nothing', !firstAgain.score && firstAgain.reason === 'already_scored');

const second = decide({
    hasCompletedQuizPart1: true,
    hasCompletedQuizPart2: true,
    scoredStage: 1,
    latestIpdState: 'STACK_GENERATED',
});
t('finishing the second half rescores at stage 2', second.score && second.stage === 2);
t('and that is a regeneration', second.score && second.regenerated === true);

const secondAgain = decide({ hasCompletedQuizPart1: true, hasCompletedQuizPart2: true, scoredStage: 2, latestIpdState: 'STACK_GENERATED' });
t('a second stage-2 score does nothing', !secondAgain.score && secondAgain.reason === 'already_scored');

const straightToSecond = decide({ hasCompletedQuizPart1: true, hasCompletedQuizPart2: true });
t('a never-scored user who finished both halves scores at stage 2', straightToSecond.score && straightToSecond.stage === 2);
t('with nothing to regenerate', straightToSecond.score && straightToSecond.regenerated === false);

for (const state of ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED']) {
    const released = decide({
        hasCompletedQuizPart1: true,
        hasCompletedQuizPart2: true,
        scoredStage: 1,
        latestIpdState: state,
    });
    t(`a plan already released as ${state} is not rescored behind their back`, !released.score && released.reason === 'plan_already_released');
}

const unreleased = decide({
    hasCompletedQuizPart1: true,
    hasCompletedQuizPart2: true,
    scoredStage: 1,
    latestIpdState: 'DOCTOR_APPROVED',
});
t('one still in review is', unreleased.score && unreleased.stage === 2);

// The old single-sitting questionnaire set only hasCompletedQuiz.
const legacy = decide({ hasCompletedQuiz: true });
t('a legacy completed quiz counts as both halves', legacy.score && legacy.stage === 2);

console.log(fail === 0 ? '\nALL FINALIZE TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
