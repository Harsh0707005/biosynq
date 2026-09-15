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
    if (question.id === 'breakoutTiming' && responses.gender !== 'Female' && question.options) {
        return {
            ...question,
            options: question.options.filter((option) => option !== 'Around menstrual cycle'),
        };
    }
    return question;
}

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
            steps.push({
                kind: 'intro',
                key: introStepKey(groupIndex),
                groupIndex,
                groupLabel,
                screenIndex,
            });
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
