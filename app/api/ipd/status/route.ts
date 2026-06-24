import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

/**
 * GET /api/ipd/status
 *
 * Returns the current IPD pipeline state for the authenticated user.
 * Used by the waiting page to poll for progress.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [ipd, healthReport, secondaryQuizCategories] = await Promise.all([
      prisma.iPD.findFirst({
        where: { userId: session.userId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          state: true,
          version: true,
          reportType: true,
          clinicalEvaluation: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.healthReport.findFirst({
        where: { userId: session.userId },
        select: { id: true },
      }),
      prisma.secondaryQuizResponse.findMany({
        where: { userId: session.userId },
        select: { category: true },
        distinct: ['category'],
      }),
    ]);

    const quizSubmitted = !!healthReport;
    const requiredSecondaryCategories = ['diet', 'activity', 'medical', 'lifestyle'];
    const completedCategories = new Set(secondaryQuizCategories.map((r) => r.category));
    const secondaryQuizCompleted = requiredSecondaryCategories.every((cat) =>
      completedCategories.has(cat),
    );

    if (!ipd) {
      return NextResponse.json({
        state: 'NO_IPD',
        userReportReady: false,
        quizSubmitted,
        secondaryQuizCompleted,
      });
    }

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
    const doctorReport = clinicalEval.doctorReport ?? {};
    const approvalBlock = doctorReport.approvalBlock ?? {};

    return NextResponse.json({
      ipdId: ipd.id,
      state: ipd.state,
      version: ipd.version,
      reportType: ipd.reportType,
      quizSubmitted,
      secondaryQuizCompleted,
      userReportReady:
        ipd.state === 'ACTIVE_CYCLE' ||
        ipd.state === 'ADMIN_APPROVED' ||
        (ipd.state === 'DOCTOR_APPROVED' && approvalBlock.user_report_released === true),
      approvalStatus: approvalBlock.approval_status ?? null,
      updatedAt: ipd.updatedAt,
    });
  } catch (error) {
    console.error('Error fetching IPD status:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
