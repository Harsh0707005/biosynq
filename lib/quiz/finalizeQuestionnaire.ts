/**
 * Turning a finished questionnaire into a plan.
 *
 * The split questionnaire ends on the client, and everything that follows — scoring, the
 * preliminary report, the IPD row, the generation job — used to be three fetches the browser
 * had to land in order. A closed tab between them left a paying customer with answers in the
 * database, no assessment and no plan, which is exactly what happened to the first one.
 *
 * So the server finalizes instead, from the answers as they were saved, and it is safe to call
 * more than once: a user who already has an IPD is left alone.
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

    return answers;
}

export type FinalizeResult =
    | { finalized: true; assessmentId: string; ipdId: string; jobQueued: boolean }
    | {
          finalized: false;
          reason: 'no_answers' | 'already_finalized' | 'user_missing' | 'incomplete';
      };

/**
 * Score everything a user has answered, attach it, and queue their plan.
 *
 * Both halves of the questionnaire are read from `QuizResponse`, so Part 1 answers count even
 * though they were saved days earlier, in another session, on another device.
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
            hasCompletedQuizPart2: true,
            quizResponses: {
                where: { section: 'lifestyle' },
                orderBy: { createdAt: 'asc' },
                select: { questionId: true, answer: true },
            },
            questionnaireResponse: { select: { responses: true } },
            ipds: { orderBy: { version: 'desc' }, take: 1, select: { id: true, version: true } },
        },
    });
    if (!user) return { finalized: false, reason: 'user_missing' };

    // Half a questionnaire is not something to build a plan from, so callers that are not the
    // Part 2 submit itself cannot force one.
    if (!user.hasCompletedQuizPart2 && !user.hasCompletedQuiz) {
        return { finalized: false, reason: 'incomplete' };
    }

    // A plan already in flight is not something to duplicate. Regenerating one is the admin's
    // job, with its own route.
    if (user.ipds.length > 0) return { finalized: false, reason: 'already_finalized' };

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

    const ipd = await prisma.iPD.create({
        data: {
            userId,
            version: (user.ipds[0]?.version ?? 0) + 1,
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

    await prisma.user.update({
        where: { id: userId },
        data: { hasCompletedQuiz: true, hasCompletedQuizPart1: true, hasCompletedQuizPart2: true },
    });

    if (user.phoneNumber) {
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

    // Generation itself takes minutes, so it runs as a job rather than on this request.
    let jobQueued = false;
    try {
        await enqueueAndDispatch({ userId, ipdId: ipd.id, triggeredBy: 'auto' });
        jobQueued = true;
    } catch (err) {
        logAppError('ipd.enqueue.questionnaire_complete', err, { userId });
    }

    return { finalized: true, assessmentId: assessmentRow.id, ipdId: ipd.id, jobQueued };
}
