/**
 * Questions do not leak across genders.
 *
 * The female-only questions after the first were each conditional on the answer before them, not
 * on gender, so a stale answer from an earlier sitting or a changed gender showed the whole chain
 * to a man. This walks the real questionnaire for each case.
 */
import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import { buildQuizSteps } from '@/lib/quiz/questionSteps';
import {
    FEMALE_ONLY_QUESTION_IDS,
    MALE_ONLY_QUESTION_IDS,
    optionsForGender,
    stripInapplicableAnswers,
} from '@/lib/quiz/questionAudience';
import { buildFinalizeAnswers } from '@/lib/quiz/finalizeQuestionnaire';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const idsShown = (responses: Record<string, unknown>) =>
    buildQuizSteps(QUIZ_SCREENS, responses)
        .filter((s) => s.kind === 'question')
        .map((s) => (s.kind === 'question' ? s.question.id : ''));

// Every answer that opens each follow-up in the female chain, as someone who had been through it would have.
const FEMALE_CHAIN = {
    pregnant: 'No',
    breastfeeding: 'No',
    periodsRegular: 'No — irregular or skipped periods',
    periodsHeavyPainful: 'Yes',
    pmsSeverity: 'Severe',
    pcosDiagnosed: 'Yes',
    cycleLength: '33+ days',
    pmsSymptoms: ['Cramps'],
};
const MALE_CHAIN = {
    maleHormonalSymptoms: ['Decreased confidence in sexual performance'],
    hormonalChangeDuration: '3–6 months',
    sexualDrive: 'Low',
};

// ---- a man with the whole female chain still saved ----
const male = idsShown({ gender: 'Male', ...FEMALE_CHAIN, ...MALE_CHAIN });
for (const id of FEMALE_ONLY_QUESTION_IDS) t(`a man is never asked ${id}`, !male.includes(id));
for (const id of MALE_ONLY_QUESTION_IDS) t(`a man is asked ${id}`, male.includes(id));

// ---- a woman with the whole male chain still saved ----
const female = idsShown({ gender: 'Female', ...FEMALE_CHAIN, ...MALE_CHAIN });
for (const id of MALE_ONLY_QUESTION_IDS) t(`a woman is never asked ${id}`, !female.includes(id));
for (const id of ['pregnant', 'periodsRegular', 'pcosDiagnosed', 'pmsSeverity', 'cycleLength', 'pmsSymptoms']) {
    t(`a woman is asked ${id}`, female.includes(id));
}

// ---- gender not known yet: neither side's questions appear ----
const unknown = idsShown({ ...FEMALE_CHAIN, ...MALE_CHAIN });
t('with no gender, no female-only question shows', [...FEMALE_ONLY_QUESTION_IDS].every((id) => !unknown.includes(id)));
t('with no gender, no male-only question shows', [...MALE_ONLY_QUESTION_IDS].every((id) => !unknown.includes(id)));

// ---- shared questions are unaffected ----
t('shared questions still show for a man', male.includes('energyLevel') && male.includes('diagnosedConditions'));
t('and for a woman', female.includes('energyLevel') && female.includes('diagnosedConditions'));

// ---- options inside a shared question ----
const conditions = QUIZ_SCREENS.flatMap((s) => s.questions).find((q) => q.id === 'diagnosedConditions')!.options!;
t('PCOS is not offered to a man', !optionsForGender('diagnosedConditions', conditions, 'Male').includes('PCOS'));
t('PCOS is offered to a woman', optionsForGender('diagnosedConditions', conditions, 'Female').includes('PCOS'));
t('sexual performance concerns are not offered to a woman', !optionsForGender('diagnosedConditions', conditions, 'Female').includes('Sexual performance concerns'));
t('they are offered to a man', optionsForGender('diagnosedConditions', conditions, 'Male').includes('Sexual performance concerns'));
t('everything else stays for both', optionsForGender('diagnosedConditions', conditions, 'Male').includes('Diabetes / Prediabetes') && optionsForGender('diagnosedConditions', conditions, 'Female').includes('Diabetes / Prediabetes'));
t('"None of the above" is never dropped', optionsForGender('diagnosedConditions', conditions, 'Male').includes('None of the above'));

// ---- the steps a man sees carry the filtered options ----
const manConditions = buildQuizSteps(QUIZ_SCREENS, { gender: 'Male' }).find(
    (s) => s.kind === 'question' && s.question.id === 'diagnosedConditions',
);
t('the rendered question for a man has no PCOS', manConditions?.kind === 'question' && !manConditions.question.options?.includes('PCOS'));

// ---- scoring never sees the other gender's answers ----
const stripped = stripInapplicableAnswers(
    { gender: 'Male', energyLevel: 'Low', ...FEMALE_CHAIN, diagnosedConditions: ['PCOS', 'Diabetes / Prediabetes'] },
    'Male',
);
t('stale female answers are removed before scoring', !('pcosDiagnosed' in stripped) && !('pmsSeverity' in stripped));
t('shared answers survive', stripped.energyLevel === 'Low');
t('a PCOS tick on a man is removed from the shared list', JSON.stringify(stripped.diagnosedConditions) === JSON.stringify(['Diabetes / Prediabetes']));

const finalized = buildFinalizeAnswers({
    quizResponses: [
        { questionId: 'gender', answer: 'Male' },
        { questionId: 'energyLevel', answer: 'Low' },
        { questionId: 'pcosDiagnosed', answer: 'Yes' },
        { questionId: 'pregnant', answer: 'No' },
    ],
});
t('the finalize step drops them too', !('pcosDiagnosed' in finalized) && !('pregnant' in finalized) && finalized.energyLevel === 'Low');

console.log(fail === 0 ? '\nALL QUESTION AUDIENCE TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
