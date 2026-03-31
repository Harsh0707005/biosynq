import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { generateUserReport } from '@/lib/ipd/generateUserReport';

/**
 * POST /api/report/user/generate
 *
 * Generates the 14-section patient-friendly User Report (PDF).
 * Per Reporting Governance Step 14: Must pull exclusively from latest approved IPD.
 *
 * GATES:
 * - Blocks if DOCTOR_APPROVAL.user_report_released = false
 * - Blocks if Escalation Mode is active
 * - No recomputation allowed at this stage
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = session.userId;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Fetch latest DOCTOR_APPROVED IPD
    const ipd = await prisma.iPD.findFirst({
      where: { userId, state: 'DOCTOR_APPROVED' },
      orderBy: { createdAt: 'desc' },
    });

    if (!ipd) {
      return NextResponse.json(
        { error: 'No approved IPD found. Doctor must approve the report first.' },
        { status: 400 },
      );
    }

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
    const doctorReport = clinicalEval.doctorReport ?? {};
    const approvalBlock = doctorReport.approvalBlock ?? {};

    // Gate: user_report_released must be true
    if (!approvalBlock.user_report_released) {
      return NextResponse.json(
        { error: 'Doctor has not released the user report yet.' },
        { status: 403 },
      );
    }

    // Gate: check escalation mode
    const ipdMetadata = clinicalEval.ipdMetadata ?? {};
    if (ipdMetadata.escalationMode) {
      return NextResponse.json(
        { error: 'Escalation Mode is active. User report cannot be generated.' },
        { status: 403 },
      );
    }

    const bodyScores = (ipd.bodyScores ?? {}) as Record<string, any>;
    const questionnaire = (ipd.questionnaire ?? {}) as Record<string, any>;

    const assessment = await prisma.userAssessment.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const deficiencies = (assessment?.deficiencies ?? []) as Array<{
      name: string;
      severity: string;
      description: string;
    }>;

    const dietGuidance = (ipd.nutrientPlan as any)?.dietGuidance ?? null;

    const report = await generateUserReport({
      patientId: userId,
      patientName: user.name || 'User',
      age: questionnaire.age ? Number(questionnaire.age) : 30,
      gender: questionnaire.gender || 'Male',
      ipdSections: clinicalEval.ipdSections ?? [],
      ipdMetadata,
      domainScores: bodyScores,
      bodyScore: bodyScores.overallScore ?? 0,
      stack: clinicalEval.stack ?? null,
      deficiencies,
      dietGuidance,
      doctorApproval: {
        doctor_name: approvalBlock.doctor_name,
        approval_date: approvalBlock.approval_date,
        approval_status: approvalBlock.approval_status,
        user_report_released: approvalBlock.user_report_released,
      },
    });

    if (!report) {
      return NextResponse.json(
        { error: 'User Report generation failed.' },
        { status: 500 },
      );
    }

    // Update health report with PDF content
    const userReportData = JSON.parse(JSON.stringify({
      userReport: {
        sections: report.sections,
        htmlContent: report.htmlContent,
        generatedAt: new Date().toISOString(),
      },
    }));

    await prisma.healthReport.upsert({
      where: {
        id: await getOrCreateHealthReportId(userId),
      },
      update: {
        nutrientPlan: userReportData,
      },
      create: {
        userId,
        reportType: 'final',
        overallScore: bodyScores.overallScore,
        nutrientPlan: userReportData,
      },
    });

    // Update IPD state
    await prisma.iPD.update({
      where: { id: ipd.id },
      data: { state: 'ACTIVE_CYCLE' },
    });

    return NextResponse.json({
      success: true,
      htmlContent: report.htmlContent,
      sectionCount: report.sections.length,
    });
  } catch (error) {
    console.error('Error generating User Report:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

async function getOrCreateHealthReportId(userId: string): Promise<string> {
  const existing = await prisma.healthReport.findFirst({
    where: { userId, reportType: 'final' },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  return existing?.id ?? 'non-existent-id';
}
