import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { sendT3 } from '@/lib/whatsapp/journey/phase1Messages';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { assessmentId } = await req.json();

    if (!assessmentId || typeof assessmentId !== 'string') {
      return NextResponse.json(
        { error: 'assessmentId is required' },
        { status: 400 },
      );
    }

    const assessment = await prisma.userAssessment.findUnique({
      where: { id: assessmentId },
    });

    if (!assessment) {
      return NextResponse.json(
        { error: 'Assessment not found' },
        { status: 404 },
      );
    }

    // Attach to current user if not already attached
    if (!assessment.userId || assessment.userId !== session.userId) {
      await prisma.userAssessment.update({
        where: { id: assessment.id },
        data: {
          userId: session.userId,
          attachedAt: new Date(),
        },
      });
    }

    // Create preliminary HealthReport from this assessment
    const domainScores = (assessment.domainScores ?? {}) as {
      energy?: number;
      sleep?: number;
      stress?: number;
      gut?: number;
      skin_hair?: number;
      hormonal?: number;
    };

    const report = await prisma.healthReport.create({
      data: {
        userId: session.userId,
        reportType: 'preliminary',
        energyScore: domainScores.energy ?? null,
        sleepScore: domainScores.sleep ?? null,
        stressScore: domainScores.stress ?? null,
        gutScore: domainScores.gut ?? null,
        skinHairScore: domainScores.skin_hair ?? null,
        hormonalScore: domainScores.hormonal ?? null,
        overallScore: assessment.bodyScore ?? null,
        deficiencies: assessment.deficiencies as any,
      },
    });

    // Create IPD version for DATA_CAPTURED / preliminary state
    const existingIpds = await prisma.iPD.findMany({
      where: { userId: session.userId },
      orderBy: { version: 'desc' },
      take: 1,
    });
    const nextVersion = existingIpds[0]?.version
      ? existingIpds[0].version + 1
      : 1;

    const enrichedQuestionnaire = enrichQuestionnaireSnapshot(assessment.answersJson, {
      severityIndices: (assessment.severityIndices ?? {}) as Record<string, number>,
    });

    await prisma.iPD.create({
      data: {
        userId: session.userId,
        version: nextVersion,
        state: 'DATA_CAPTURED',
        reportType: 'preliminary',
        questionnaire: enrichedQuestionnaire as Prisma.InputJsonValue,
        bodyScores: {
          energyScore: domainScores.energy ?? null,
          sleepScore: domainScores.sleep ?? null,
          stressScore: domainScores.stress ?? null,
          gutScore: domainScores.gut ?? null,
          skinHairScore: domainScores.skin_hair ?? null,
          hormonalScore: domainScores.hormonal ?? null,
          overallScore: assessment.bodyScore ?? null,
        } as Prisma.InputJsonValue,
        rulebookVersions: {
          bodyScoreEngine: process.env.BODY_SCORE_ENGINE_VERSION ?? '1.0',
          questionnaireScoringMap:
            process.env.QUESTIONNAIRE_SCORING_VERSION ?? '2.0',
          clinicalRulebook:
            process.env.CLINICAL_RULEBOOK_VERSION ?? '1.1',
          labRulebook: process.env.LAB_RULEBOOK_VERSION ?? '1.0',
          pricingRulebook:
            process.env.PRICING_RULEBOOK_VERSION ?? '10.0',
          dietaryRulebook:
            process.env.DIETARY_RULEBOOK_VERSION ?? '1.0',
          reportingGovernance:
            process.env.REPORTING_GOVERNANCE_VERSION ?? '1.0',
        },
      },
    });

    // Mark user as having completed quiz
    const user = await prisma.user.update({
      where: { id: session.userId },
      data: { hasCompletedQuiz: true },
      select: { phoneNumber: true, name: true },
    });

    // WhatsApp journey: fire T3, record questionnaire_submitted, advance to phase 2
    if (user.phoneNumber) {
      try {
        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(user.phoneNumber);
        if (!(await hasAutomationEventFired(conversationId, 'questionnaire_submitted'))) {
          await recordAutomationEvent(conversationId, 'questionnaire_submitted');
          await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { phase: 2, phaseEnteredAt: new Date() },
          });
          await sendT3(conversationId, waPhoneNumber, user.name ?? '');
        }
      } catch (err) {
        logAppError('whatsapp.journey.questionnaire_submitted', err, { userId: session.userId });
      }
    }

    enqueueAndDispatch({ userId: session.userId, triggeredBy: 'auto' }).catch(err =>
      console.error('[Assessment Attach] Worker error:', err),
    );

    return NextResponse.json({ success: true, reportId: report.id });
  } catch (error) {
    console.error('Error attaching assessment to user:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

