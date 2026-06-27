/**
 * Shared utility: generate + store the user report for a given userId.
 * Works for newly released IPDs (ADMIN_APPROVED) and existing users already in
 * post-release states (ACTIVE_CYCLE, REVIEW_WINDOW, PAUSED).
 */

import { prisma } from '@/lib/prisma/db';
import { generateUserReport } from '@/lib/ipd/generateUserReport';

const RELEASED_STATES = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED'];

export async function generateAndStoreUserReport(userId: string): Promise<{ ok: boolean; reason?: string }> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    if (!user) return { ok: false, reason: 'User not found' };

    const ipd = await prisma.iPD.findFirst({
        where: { userId, state: { in: RELEASED_STATES } },
        orderBy: { version: 'desc' },
    });

    if (!ipd) return { ok: false, reason: 'No released IPD found for this user' };

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
    const ipdMetadata = clinicalEval.ipdMetadata ?? {};

    if (ipdMetadata.escalationMode) {
        return { ok: false, reason: 'Escalation Mode active — user report blocked' };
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

    const approvalBlock = clinicalEval.doctorReport?.approvalBlock ?? {};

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
            doctor_name: approvalBlock.doctor_name ?? 'Uveraa Clinical Team',
            approval_date: approvalBlock.approval_date ?? new Date().toISOString(),
            approval_status: approvalBlock.approval_status ?? 'APPROVED',
            user_report_released: true,
        },
    });

    if (!report) return { ok: false, reason: 'generateUserReport returned null' };

    const userReportPayload = JSON.parse(JSON.stringify({
        userReport: {
            sections: report.sections,
            htmlContent: report.htmlContent,
            generatedAt: new Date().toISOString(),
        },
    }));

    const existing = await prisma.healthReport.findFirst({
        where: { userId, reportType: 'final' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
    });

    if (existing) {
        await prisma.healthReport.update({
            where: { id: existing.id },
            data: { nutrientPlan: userReportPayload },
        });
    } else {
        await prisma.healthReport.create({
            data: {
                userId,
                reportType: 'final',
                overallScore: bodyScores.overallScore ?? null,
                nutrientPlan: userReportPayload,
            },
        });
    }

    // Only advance state from ADMIN_APPROVED → ACTIVE_CYCLE; leave already-active states alone
    if (ipd.state === 'ADMIN_APPROVED') {
        await prisma.iPD.update({
            where: { id: ipd.id },
            data: { state: 'ACTIVE_CYCLE' },
        });
    }

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: ipd.id,
            actor: 'system',
            action: 'user_report_generated',
            summary: ipd.state === 'ADMIN_APPROVED'
                ? 'User health report generated automatically on admin release'
                : 'User health report generated for existing active user',
        },
    });

    return { ok: true };
}
