/**
 * One-question-per-page questionnaire flow.
 *
 * The questionnaire data is authored as screens that each hold several questions. The v2
 * flow shows a single question per page, so the screens are flattened into an ordered list
 * of steps. Visibility depends on earlier answers (conditional follow-ups), which means the
 * list is rebuilt from the current responses on every render rather than stored.
 *
 * Steps are addressed by a stable key, never by index. Answering a question can reveal a
 * follow-up that slots in right after it; an index would then point one step too early or
 * too late, and the person would either see a question twice or skip the new one.
 */

import type { QuizQuestion, QuizScreen } from '@/lib/types/quiz';
import { QUIZ_MASTER_GROUP_LABELS, getQuizMasterGroupIndex } from '@/lib/data/quizQuestions';
import { isQuestionForGender, optionsForGender } from '@/lib/quiz/questionAudience';

const NONE_VALUES = ['None of the above', 'None of these'];

type Responses = Record<string, unknown>;

export type QuizStep =
    | {
          kind: 'intro';
          key: string;
          groupIndex: number;
          groupLabel: string;
          screenIndex: number;
      }
    | {
          kind: 'question';
          key: string;
          question: QuizQuestion;
          screen: QuizScreen;
          screenIndex: number;
          groupIndex: number;
          groupLabel: string;
          /** Screen-level context, shown under the first question of that screen. */
          screenNote: string | null;
      };

export const introStepKey = (groupIndex: number) => `intro:${groupIndex}`;
export const questionStepKey = (questionId: string) => `q:${questionId}`;

/**
 * True when a conditional with a sentinel value is satisfied.
 *   __any_stress__     any stress symptom selected (not "None of the above")
 *   __any_concern__    any concern selected in a multi-select (not "None of these")
 *   __any_condition__  any medical condition selected (not "None of the above" / "Other")
 *   __includes_other__ multi-select includes "Other" (free-text follow-up)
 */
export function evaluateSpecialConditional(sentinel: string, dependentValue: unknown): boolean {
    if (!Array.isArray(dependentValue) || dependentValue.length === 0) return false;
    const values = dependentValue as string[];

    if (sentinel === '__any_stress__' || sentinel === '__any_concern__') {
        return values.some((v) => !NONE_VALUES.includes(v));
    }
    if (sentinel === '__includes_other__') {
        return values.includes('Other');
    }
    if (sentinel === '__any_condition__') {
        return values.some((v) => !NONE_VALUES.includes(v) && v !== 'Other');
    }
    return false;
}

/** Conditional visibility, unchanged from the screen-based quiz. */
export function isQuestionVisible(question: QuizQuestion, responses: Responses): boolean {
    // A question for the other gender is never shown, whatever its conditional chain says.
    if (!isQuestionForGender(question.id, responses.gender)) return false;
    if (!question.conditional) return true;

    const { dependsOn, value } = question.conditional;
    const dependentValue = responses[dependsOn];

    if (typeof value === 'string' && value.startsWith('__')) {
        return evaluateSpecialConditional(value, dependentValue);
    }

    if (Array.isArray(value)) {
        if (Array.isArray(dependentValue)) {
            return dependentValue.some((v: string) => value.includes(v));
        }
        return value.includes(dependentValue as string);
    }
    if (Array.isArray(dependentValue)) {
        return dependentValue.includes(value);
    }
    if (question.id === 'medicationDetails') {
        // Do not ask medication details when no diagnosed condition is selected.
        const hasAnyCondition = evaluateSpecialConditional(
            '__any_condition__',
            responses.diagnosedConditions
        );
        return hasAnyCondition && dependentValue === value;
    }
    return dependentValue === value;
}

/** Answer-dependent tweaks to a question's options, unchanged from the screen-based quiz. */
export function adaptQuestion(question: QuizQuestion, responses: Responses): QuizQuestion {
    if (question.options && (question.id === 'diagnosedConditions')) {
        return { ...question, options: optionsForGender(question.id, question.options, responses.gender) };
    }
    if (question.id === 'breakoutTiming' && responses.gender !== 'Female' && question.options) {
        return {
            ...question,
            options: question.options.filter((option) => option !== 'Around menstrual cycle'),
        };
    }
    return question;
}

/**
 * Which master groups open with their own intro screen.
 *
 * Six groups meant six full screens whose only control was Continue: six taps and six page
 * transitions carrying no question, which on 4G in an in-app browser is a real share of the time
 * people spend here. The five mid-quiz ones are gone — the section name is already in the
 * progress bar and in the eyebrow above each question.
 *
 * The first is kept. It is the screen an ad click lands on, and it is the only one that is not
 * interrupting someone already part way through. 'all' restores the old behaviour, 'none'
 * removes the opening screen too.
 */
export const SECTION_INTROS: 'all' | 'first' | 'none' = 'first';

export function buildQuizSteps(
    screens: QuizScreen[],
    responses: Responses,
    shouldSkip: (questionId: string) => boolean = () => false
): QuizStep[] {
    const steps: QuizStep[] = [];
    let lastGroup = -1;

    screens.forEach((screen, screenIndex) => {
        const questions = screen.questions
            .filter((q) => !shouldSkip(q.id))
            .filter((q) => isQuestionVisible(q, responses))
            .map((q) => adaptQuestion(q, responses));
        if (questions.length === 0) return;

        const groupIndex = getQuizMasterGroupIndex(screen.id);
        const groupLabel = QUIZ_MASTER_GROUP_LABELS[groupIndex] ?? '';

        // One short intro per master group, not per screen: six breaths across the flow
        // rather than a pause before every handful of questions.
        if (groupIndex !== lastGroup) {
            const wantsIntro =
                SECTION_INTROS === 'all' || (SECTION_INTROS === 'first' && groupIndex === 0);
            if (wantsIntro) {
                steps.push({
                    kind: 'intro',
                    key: introStepKey(groupIndex),
                    groupIndex,
                    groupLabel,
                    screenIndex,
                });
            }
            lastGroup = groupIndex;
        }

        // A screen's note is context for the whole screen, so it goes on its first question,
        // unless an intro was just shown: that already explained the section, and the note
        // would only repeat it under a question it does not describe (e.g. "What is your name?").
        const followsIntro = steps[steps.length - 1]?.kind === 'intro';

        questions.forEach((question, i) => {
            steps.push({
                kind: 'question',
                key: questionStepKey(question.id),
                question,
                screen,
                screenIndex,
                groupIndex,
                groupLabel,
                screenNote: i === 0 && !followsIntro ? (screen.microPrompt ?? null) : null,
            });
        });
    });

    return steps;
}

/**
 * Resolve where to stand in a freshly built step list.
 *
 * A saved key can go missing when an earlier answer changed and hid that follow-up, or when
 * the questionnaire config changed between visits. Rather than dropping the person back to
 * the start, fall back to the first step of the screen they were on, then to the start.
 */
export function resolveStepIndex(
    steps: QuizStep[],
    key: string | null,
    fallbackScreenIndex?: number | null
): number {
    if (steps.length === 0) return 0;
    if (key) {
        const idx = steps.findIndex((s) => s.key === key);
        if (idx >= 0) return idx;
    }
    if (fallbackScreenIndex != null && Number.isFinite(fallbackScreenIndex)) {
        const idx = steps.findIndex(
            (s) => s.kind === 'question' && s.screenIndex >= fallbackScreenIndex
        );
        if (idx >= 0) return idx;
    }
    return 0;
}

type Answers = Record<string, any>;

/**
 * Whether a question has been answered well enough to move past it.
 *
 * Optional questions always count: someone who chose to leave one blank has answered it as far
 * as the flow is concerned, and must not be sent back to it on their next visit.
 */
export function isQuestionAnswered(q: QuizQuestion, answers: Answers): boolean {
    if (q.optional) return true;
    const answer = answers[q.id];

    if (q.type === 'multi') {
        if (Array.isArray(answer)) return answer.length > 0;
        return typeof answer === 'string' && answer.trim().length > 0;
    }
    if (q.type === 'height' || q.type === 'waist') {
        return Boolean(
            answer &&
            typeof answer === 'object' &&
            answer.value !== undefined &&
            answer.value !== null &&
            answer.value !== '' &&
            !isNaN(Number(answer.value)) &&
            answer.unit,
        );
    }
    if (q.type === 'number') {
        return answer !== undefined && answer !== null && answer !== '' && !isNaN(Number(answer));
    }
    if (q.type === 'text') {
        if (Array.isArray(answer)) {
            return answer.length > 0 && answer.some((entry) => String(entry).trim().length > 0);
        }
        return answer !== undefined && answer !== null && String(answer).trim().length > 0;
    }
    if (q.type === 'goals') {
        return Boolean(
            answer &&
            typeof answer === 'object' &&
            Array.isArray(answer.primary_goals) &&
            answer.primary_goals.length > 0,
        );
    }
    return answer !== undefined && answer !== null && answer !== '';
}

/**
 * Where a returning visitor belongs: the first question they have not answered.
 *
 * Derived from the answers rather than from the position marker the quiz saves as it goes. The
 * marker can be missing, stale or point at a question a later edit removed, and when it was
 * trusted alone a returning visitor landed back on question one and had to walk forward through
 * everything they had already filled in.
 *
 * Returns -1 when every question is answered; the caller decides where that belongs.
 */
export function firstUnansweredStepIndex(steps: QuizStep[], responses: Answers): number {
    return steps.findIndex((s) => s.kind === 'question' && !isQuestionAnswered(s.question, responses));
}

/**
 * The step a returning visitor should land on.
 *
 * The first unanswered question wins, because that is the only thing left to do. With nothing
 * left, their saved marker decides, so someone who stopped on the last page to re-read an answer
 * lands back there rather than being thrown to the end.
 */
export function resolveResumeIndex(
    steps: QuizStep[],
    responses: Answers,
    savedKey: string | null,
    savedScreenIndex?: number | null,
): number {
    if (steps.length === 0) return 0;
    const pending = firstUnansweredStepIndex(steps, responses);
    if (pending >= 0) {
        // Nothing answered yet: open on the welcome screen rather than the first question, so a
        // brand-new visitor does not start on height with the intro skipped. Anyone part way
        // through goes straight to the pending question.
        const nothingBefore = !steps.slice(0, pending).some((s) => s.kind === 'question');
        return nothingBefore && pending > 0 ? 0 : pending;
    }
    return resolveStepIndex(steps, savedKey, savedScreenIndex);
}

/** Progress through the questions only, so intro screens do not inflate the percentage. */
export function questionProgress(steps: QuizStep[], index: number): { answered: number; total: number; percent: number } {
    const total = steps.filter((s) => s.kind === 'question').length;
    const answered = steps.slice(0, index).filter((s) => s.kind === 'question').length;
    return {
        answered,
        total,
        percent: total === 0 ? 0 : Math.round((answered / total) * 100),
    };
}
