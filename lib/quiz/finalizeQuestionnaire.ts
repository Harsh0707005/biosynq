/**
 * Turning a questionnaire into a plan, in two passes.
 *
 * The questionnaire is split: the first 60% is answered before anyone pays, the last 40% after
 * the blood work is arranged. Both halves produce a plan. The first half gives a preliminary one
 * the clinical team can already read; finishing the second half scores the fuller answer set and
 * regenerates it, so the plan improves rather than waiting for a questionnaire that may take days
 * to finish.
 *
 * All of it happens here, on the server, from the answers as they were saved. It used to be three
 * fetches the browser had to land in order, and a closed tab between them left a paying customer
 * with answers in the database and no plan at all.
 *
 * Calling this twice for the same stage is a no-op, so completion handlers, retries and the
 * blood-results backstop can all call it freely.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { runPreliminaryAssessment } from '@/lib/assessment/preliminaryScoring';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { sendT3 } from '@/lib/whatsapp/journey/phase1Messages';
import { QUIZ_PROGRESS_QUESTION_ID } from '@/lib/quiz/stuckQuestionnairePage';
import { stripInapplicableAnswers } from '@/lib/quiz/questionAudience';

/** Bookkeeping rows the quiz saves next to real answers. */
const PROGRESS_QUESTION_IDS = new Set([
    QUIZ_PROGRESS_QUESTION_ID,
    '__lifestyle_progress_part2__',
]);

/**
 * Every answer that counts, from both halves plus the few fields that were never asked.
 *
 * Part 1 was answered in an earlier session, so it only exists as saved rows; the client's idea
 * of "the responses" is whichever half it happens to be showing.
 */
export function buildFinalizeAnswers(input: {
    quizResponses: Array<{ questionId: string; answer: unknown }>;
    profile?: { name?: string | null; age?: number | null; gender?: string | null };
    startAnswers?: unknown;
}): Record<string, unknown> {
    const answers: Record<string, unknown> = {};
    for (const row of input.quizResponses) {
        if (PROGRESS_QUESTION_IDS.has(row.questionId)) continue;
        answers[row.questionId] = row.answer;
    }
    if (Object.keys(answers).length === 0) return answers;

    // The client used to post these alongside the answers because they are prefilled, not asked.
    const profile = input.profile;
    if (profile?.name && !answers.name) answers.name = profile.name;
    if (profile?.age != null && answers.age == null) answers.age = profile.age;
    if (profile?.gender && !answers.gender) answers.gender = profile.gender;

    // What /start collected before the questionnaire proper: city, goals, primary goal.
    const start = input.startAnswers;
    if (start && typeof start === 'object' && !Array.isArray(start)) {
        for (const [key, value] of Object.entries(start as Record<string, unknown>)) {
            if (answers[key] === undefined) answers[key] = value;
        }
    }

    // Nothing answered for the other gender reaches a score: a person who changed their gender on
    // the details form keeps their old answers in the database.
    return stripInapplicableAnswers(answers, answers.gender);
}

export type FinalizeResult =
    | {
          finalized: true;
          /** 1 after the first half of the questionnaire, 2 once both halves are in. */
          stage: 1 | 2;
          /** True when this replaces a plan built from the first half alone. */
          regenerated: boolean;
          assessmentId: string;
          ipdId: string | null;
          jobQueued: boolean;
      }
    | {
          finalized: false;
          reason:
              | 'no_answers'
              | 'user_missing'
              | 'incomplete'
              | 'already_scored'
              | 'plan_already_released';
      };

/**
 * States in which the person already has a plan they can open and act on. Rescoring one of those
 * behind their back is an admin's call, not something a late questionnaire answer should do.
 */
const RELEASED_IPD_STATES = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED'];

export type FinalizeDecision =
    | { score: true; stage: 1 | 2; regenerated: boolean }
    | { score: false; reason: 'incomplete' | 'already_scored' | 'plan_already_released' };

/**
 * Whether there is anything new to score, and if so from how much of the questionnaire.
 *
 * Two halves and a plan that can be built from either one means several ways to arrive here
 * with nothing to do: the same half twice, a retry, the blood-results backstop.
 */
export function decideFinalizeAction(input: {
    hasCompletedQuizPart1: boolean;
    hasCompletedQuizPart2: boolean;
    hasCompletedQuiz: boolean;
    /** The stage of the newest assessment, or null when they have never been scored. */
    scoredStage: number | null;
    /** The state of their newest IPD, or null when they have none. */
    latestIpdState: string | null;
}): FinalizeDecision {
    const bothHalvesIn = input.hasCompletedQuizPart2 || input.hasCompletedQuiz;
    const stage: 1 | 2 = bothHalvesIn ? 2 : 1;

    // Nobody gets scored off a questionnaire they have not even half finished.
    if (!bothHalvesIn && !input.hasCompletedQuizPart1) return { score: false, reason: 'incomplete' };

    // An assessment at this stage or beyond already covers these answers. A stage-1 score is
    // superseded by stage 2, which is what makes finishing the second half worth doing.
    if (input.scoredStage !== null && input.scoredStage >= stage) {
        return { score: false, reason: 'already_scored' };
    }

    const regenerated = input.scoredStage !== null && input.latestIpdState !== null;

    // A released plan is one the person is already acting on, so a late rescore does not quietly
    // replace it.
    if (regenerated && RELEASED_IPD_STATES.includes(input.latestIpdState as string)) {
        return { score: false, reason: 'plan_already_released' };
    }

    return { score: true, stage, regenerated };
}

/**
 * Score everything a user has answered so far, attach it, and queue their plan.
 *
 * Both halves are read from `QuizResponse`, so the first half counts even though it was answered
 * days earlier, in another session, on another device.
 */
export async function finalizeQuestionnaireForUser(userId: string): Promise<FinalizeResult> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            name: true,
            phoneNumber: true,
            age: true,
            gender: true,
            hasCompletedQuiz: true,
            hasCompletedQuizPart1: true,
            hasCompletedQuizPart2: true,
            quizResponses: {
                where: { section: 'lifestyle' },
                orderBy: { createdAt: 'asc' },
                select: { questionId: true, answer: true },
            },
            questionnaireResponse: { select: { responses: true } },
            ipds: {
                orderBy: { version: 'desc' },
                take: 1,
                select: { id: true, version: true, state: true },
            },
            assessments: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { questionnaireStage: true },
            },
        },
    });
    if (!user) return { finalized: false, reason: 'user_missing' };

    const latestIpd = user.ipds[0] ?? null;
    const decision = decideFinalizeAction({
        hasCompletedQuizPart1: user.hasCompletedQuizPart1,
        hasCompletedQuizPart2: user.hasCompletedQuizPart2,
        hasCompletedQuiz: user.hasCompletedQuiz,
        scoredStage: user.assessments[0]?.questionnaireStage ?? null,
        latestIpdState: latestIpd?.state ?? null,
    });
    if (!decision.score) return { finalized: false, reason: decision.reason };
    const { stage, regenerated } = decision;

    const startAnswers = user.questionnaireResponse?.responses;
    const answers = buildFinalizeAnswers({
        quizResponses: user.quizResponses,
        profile: { name: user.name, age: user.age, gender: user.gender },
        startAnswers,
    });
    if (Object.keys(answers).length === 0) return { finalized: false, reason: 'no_answers' };

    const { responses, assessment } = runPreliminaryAssessment(answers);

    const assessmentRow = await prisma.userAssessment.create({
        data: {
            userId,
            answersJson: responses as Prisma.InputJsonValue,
            severityIndices: assessment.severity_indices,
            domainScores: assessment.domain_scores,
            bodyScore: assessment.body_score,
            deficiencies: assessment.deficiencies as unknown as Prisma.InputJsonValue,
            planCategories: assessment.plan_categories,
            questionnaireStage: stage,
            attachedAt: new Date(),
        },
    });

    const d = assessment.domain_scores;
    const bodyScores = {
        energyScore: d.energy ?? null,
        sleepScore: d.sleep ?? null,
        stressScore: d.stress ?? null,
        gutScore: d.gut ?? null,
        skinHairScore: d.skin_hair ?? null,
        hormonalScore: d.hormonal ?? null,
        overallScore: assessment.body_score ?? null,
    };

    await prisma.healthReport.create({
        data: {
            userId,
            reportType: 'preliminary',
            ...bodyScores,
            deficiencies: assessment.deficiencies as unknown as Prisma.InputJsonValue,
        },
    });

    // The first pass opens the record the pipeline then builds versions on top of. A regeneration
    // already has one, and the pipeline adds its own version, so there is nothing to open.
    const ipd = regenerated
        ? null
        : await prisma.iPD.create({
              data: {
                  userId,
                  version: (latestIpd?.version ?? 0) + 1,
                  state: 'DATA_CAPTURED',
                  reportType: 'preliminary',
                  questionnaire: enrichQuestionnaireSnapshot(responses, {
                      severityIndices: assessment.severity_indices,
                      questionnaireResponse: startAnswers,
                  }) as Prisma.InputJsonValue,
                  bodyScores: bodyScores as Prisma.InputJsonValue,
                  rulebookVersions: {
                      bodyScoreEngine: process.env.BODY_SCORE_ENGINE_VERSION ?? '1.0',
                      questionnaireScoringMap: process.env.QUESTIONNAIRE_SCORING_VERSION ?? '2.0',
                      clinicalRulebook: process.env.CLINICAL_RULEBOOK_VERSION ?? '1.1',
                      labRulebook: process.env.LAB_RULEBOOK_VERSION ?? '1.0',
                      pricingRulebook: process.env.PRICING_RULEBOOK_VERSION ?? '10.0',
                      dietaryRulebook: process.env.DIETARY_RULEBOOK_VERSION ?? '1.0',
                      reportingGovernance: process.env.REPORTING_GOVERNANCE_VERSION ?? '1.0',
                  },
              },
              select: { id: true },
          });

    // T3 says the questionnaire is submitted, which is only true once both halves are.
    if (stage === 2 && user.phoneNumber) {
        try {
            const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(
                user.phoneNumber,
            );
            if (!(await hasAutomationEventFired(conversationId, 'questionnaire_submitted'))) {
                await recordAutomationEvent(conversationId, 'questionnaire_submitted');
                await prisma.whatsAppConversation.update({
                    where: { id: conversationId },
                    data: { phase: 2, phaseEnteredAt: new Date() },
                });
                await sendT3(conversationId, waPhoneNumber, user.name ?? '');
            }
        } catch (err) {
            logAppError('whatsapp.journey.questionnaire_submitted', err, { userId });
        }
    }

    // Generation itself takes minutes, so it runs as a job rather than on this request. A
    // regeneration has to bypass the readiness check, whose whole job is to refuse a second plan
    // from the same answers — these are new answers.
    let jobQueued = false;
    try {
        const job = await enqueueAndDispatch({
            userId,
            ...(ipd ? { ipdId: ipd.id } : {}),
            triggeredBy: 'auto',
            skipReadiness: regenerated,
        });
        jobQueued = !job.alreadyRunning;
    } catch (err) {
        logAppError('ipd.enqueue.questionnaire_complete', err, { userId });
    }

    return {
        finalized: true,
        stage,
        regenerated,
        assessmentId: assessmentRow.id,
        ipdId: ipd?.id ?? latestIpd?.id ?? null,
        jobQueued,
    };
}
