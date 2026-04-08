import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { checkReadiness, runAutoGeneratePipeline } from '@/lib/ipd/autoGeneratePipeline';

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

    await prisma.iPD.create({
      data: {
        userId: session.userId,
        version: nextVersion,
        state: 'DATA_CAPTURED',
        reportType: 'preliminary',
        questionnaire: assessment.answersJson as Prisma.InputJsonValue,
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
    await prisma.user.update({
      where: { id: session.userId },
      data: { hasCompletedQuiz: true },
    });

    // Trigger IPD generation immediately — questionnaire completion is sufficient.
    // Blood report is not required; pipeline generates a preliminary IPD now and
    // can be regenerated with lab data when it arrives.
    checkReadiness(session.userId).then(({ ready, reason }) => {
      if (ready) {
        console.log(`[Assessment Attach] Triggering auto-pipeline for user ${session.userId.slice(-8)}`);
        runAutoGeneratePipeline(session.userId).then(result => {
          console.log(`[Assessment Attach] Pipeline result:`, result);
        }).catch(err => console.error('[Assessment Attach] Pipeline error:', err));
      } else {
        console.log(`[Assessment Attach] Pipeline skipped for user ${session.userId.slice(-8)}: ${reason}`);
      }
    }).catch(err => console.error('[Assessment Attach] Readiness check error:', err));

    return NextResponse.json({ success: true, reportId: report.id });
  } catch (error) {
    console.error('Error attaching assessment to user:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

