import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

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
        nutrientPlan: null,
      },
    });

    // Mark user as having completed quiz
    await prisma.user.update({
      where: { id: session.userId },
      data: { hasCompletedQuiz: true },
    });

    return NextResponse.json({ success: true, reportId: report.id });
  } catch (error) {
    console.error('Error attaching assessment to user:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

