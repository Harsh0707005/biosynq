import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';

/**
 * POST /api/report/doctor/approve
 *
 * Doctor approval workflow per Reporting Governance Step 13.
 * Doctor may: modify dosage, add/remove SKU, adjust duration.
 * Every modification creates a new IPD version + re-runs overlap/pricing.
 *
 * Body: {
 *   ipdId: string,
 *   action: 'APPROVED' | 'WITH_MODIFICATIONS' | 'REJECTED',
 *   doctorName: string,
 *   doctorLicense: string,
 *   releaseUserReport: boolean,
 *   modifications?: string[],
 *   modifiedStack?: any,
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      ipdId,
      action,
      doctorName,
      doctorLicense,
      releaseUserReport = false,
      modifications = [],
      modifiedStack,
    } = body;

    if (!ipdId || !action || !doctorName) {
      return NextResponse.json(
        { error: 'Missing required fields: ipdId, action, doctorName' },
        { status: 400 },
      );
    }

    const validActions = ['APPROVED', 'WITH_MODIFICATIONS', 'REJECTED'];
    if (!validActions.includes(action)) {
      return NextResponse.json(
        { error: `Invalid action. Must be one of: ${validActions.join(', ')}` },
        { status: 400 },
      );
    }

    const ipd = await prisma.iPD.findUnique({ where: { id: ipdId } });
    if (!ipd) {
      return NextResponse.json({ error: 'IPD not found' }, { status: 404 });
    }

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
    const doctorReport = clinicalEval.doctorReport ?? {};

    const approvalBlock = {
      doctor_name: doctorName,
      license: doctorLicense || null,
      approval_date: new Date().toISOString(),
      approval_timestamp: Date.now(),
      approval_status: action,
      user_report_released: action === 'APPROVED' ? releaseUserReport : false,
      modifications,
    };

    // If doctor modified the stack, create a new IPD version
    if (action === 'WITH_MODIFICATIONS' && modifiedStack) {
      await ensureSkuMasterLoaded();
      const resolvedPricing = await resolveStackPricingFromExcel(
        {
          mandatory: modifiedStack.mandatory ?? [],
          optional: modifiedStack.optional ?? [],
        },
        (ipd.pricing ?? null) as Record<string, unknown> | null,
      );
      const newVersion = ipd.version + 1;
      const newIPD = await prisma.iPD.create({
        data: {
          userId: ipd.userId,
          version: newVersion,
          state: 'DOCTOR_APPROVED',
          reportType: ipd.reportType,
          // Both default on the model, so leaving them out quietly moved a Month 2 plan back to
          // cycle 1 and dropped the founders discount.
          cycleNumber: ipd.cycleNumber,
          foundersDiscount: ipd.foundersDiscount,
          questionnaire: (ipd.questionnaire as any) ?? undefined,
          secondaryQuestionnaire: (ipd.secondaryQuestionnaire as any) ?? undefined,
          labs: (ipd.labs as any) ?? undefined,
          bodyScores: (ipd.bodyScores as any) ?? undefined,
          clinicalEvaluation: JSON.parse(JSON.stringify({
            ...clinicalEval,
            stack: modifiedStack,
            doctorReport: {
              ...doctorReport,
              approvalBlock,
            },
          })),
          nutrientPlan: (ipd.nutrientPlan as any) ?? undefined,
          pricing: resolvedPricing
            ? (JSON.parse(JSON.stringify(resolvedPricing)) as object)
            : undefined,
          rulebookVersions: (ipd.rulebookVersions as any) ?? undefined,
        },
      });

      return NextResponse.json({
        success: true,
        ipdId: newIPD.id,
        version: newIPD.version,
        state: newIPD.state,
        approvalStatus: action,
        userReportReleased: approvalBlock.user_report_released,
      });
    }

    // Update existing IPD with approval
    const newState = action === 'REJECTED' ? 'DOCTOR_REVIEW' : 'DOCTOR_APPROVED';

    await prisma.iPD.update({
      where: { id: ipdId },
      data: {
        state: newState,
        clinicalEvaluation: JSON.parse(JSON.stringify({
          ...clinicalEval,
          doctorReport: {
            ...doctorReport,
            approvalBlock,
          },
        })),
      },
    });

    return NextResponse.json({
      success: true,
      ipdId,
      state: newState,
      approvalStatus: action,
      userReportReleased: approvalBlock.user_report_released,
    });
  } catch (error) {
    console.error('Error processing doctor approval:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
