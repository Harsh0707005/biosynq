import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { generateDoctorReport } from '@/lib/ipd/generateDoctorReport';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';

/**
 * POST /api/report/doctor/generate
 *
 * Generates the 9-section Doctor Report from the latest IPD.
 * Per Reporting Governance Step 12: Doctor Report must pull 1:1 from IPD.
 * No recalculation permitted.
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

    // Fetch latest IPD (should be IPD_GENERATED or STACK_GENERATED)
    const ipd = await prisma.iPD.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    if (!ipd) {
      return NextResponse.json(
        { error: 'No IPD found. Generate IPD first.' },
        { status: 400 },
      );
    }

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
    const ipdSections = clinicalEval.ipdSections ?? [];
    const ipdMetadata = clinicalEval.ipdMetadata ?? {};
    const bodyScores = (ipd.bodyScores ?? {}) as Record<string, any>;
    const questionnaire = (ipd.questionnaire ?? {}) as Record<string, any>;
    const labs = (ipd.labs ?? null) as Record<string, any> | null;

    await ensureSkuMasterLoaded();
    const stackForPricing = clinicalEval.stack ?? null;
    const pricing = await resolveStackPricingFromExcel(
        stackForPricing
            ? {
                  mandatory: stackForPricing.mandatory ?? [],
                  optional: stackForPricing.optional ?? [],
              }
            : null,
        (ipd.pricing ?? null) as Record<string, unknown> | null,
    );

    const assessment = await prisma.userAssessment.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const severityIndices = (assessment?.severityIndices ?? {}) as Record<string, number>;
    const deficiencies = (assessment?.deficiencies ?? []) as Array<{
      name: string;
      severity: string;
      description: string;
    }>;

    const age = questionnaire.age ? Number(questionnaire.age) : 30;
    const gender = questionnaire.gender || 'Male';

    const report = await generateDoctorReport({
      patientId: userId,
      patientName: user.name || 'User',
      age,
      gender,
      ipdSections,
      ipdMetadata,
      questionnaire,
      labs,
      severityIndices,
      domainScores: bodyScores,
      bodyScore: bodyScores.overallScore ?? 0,
      stack: clinicalEval.stack ?? null,
      deficiencies,
      pricing,
      safetyFlags: clinicalEval.safetyFlags ?? null,
    });

    if (!report) {
      return NextResponse.json(
        { error: 'Doctor Report generation failed.' },
        { status: 500 },
      );
    }

    // Update IPD with doctor report data
    await prisma.iPD.update({
      where: { id: ipd.id },
      data: {
        state: 'DOCTOR_REVIEW',
        clinicalEvaluation: JSON.parse(JSON.stringify({
          ...clinicalEval,
          doctorReport: {
            sections: report.sections,
            approvalBlock: report.approvalBlock,
            generatedAt: new Date().toISOString(),
          },
        })),
      },
    });

    return NextResponse.json({
      success: true,
      ipdId: ipd.id,
      htmlContent: report.htmlContent,
      sectionCount: report.sections.length,
      approvalStatus: report.approvalBlock.approval_status,
    });
  } catch (error) {
    console.error('Error generating Doctor Report:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
