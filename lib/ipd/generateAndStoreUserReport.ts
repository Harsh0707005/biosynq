/**
 * Shared utility: generate + store the user report for a given userId.
 * Works for newly released IPDs (ADMIN_APPROVED) and existing users already in
 * post-release states (ACTIVE_CYCLE, REVIEW_WINDOW, PAUSED).
 */

import { prisma } from '@/lib/prisma/db';
import { generateUserReport } from '@/lib/ipd/generateUserReport';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMasterLoader';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { enhanceDoctorNoteForReport } from '@/lib/ipd/enhanceDoctorNote';
import { sendUserHealthReportNotification } from '@/lib/whatsapp/journey/phase3Messages';

const RELEASED_STATES = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED'];

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function formatGoals(goals: unknown): string {
  if (Array.isArray(goals)) return goals.join(' · ');
  if (typeof goals === 'string') return goals;
  return 'Better Health';
}

function formatDate(dateStr: string | undefined): string {
  if (!dateStr) return new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
}

export async function generateAndStoreUserReport(userId: string, options?: { skipStateFilter?: boolean }): Promise<{ ok: boolean; reason?: string }> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, age: true, gender: true },
    });
    if (!user) return { ok: false, reason: 'User not found' };

    const ipd = await prisma.iPD.findFirst({
        where: options?.skipStateFilter ? { userId } : { userId, state: { in: RELEASED_STATES } },
        orderBy: { version: 'desc' },
    });

    if (!ipd) return { ok: false, reason: 'No IPD found for this user' };

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
    const ipdMetadata = clinicalEval.ipdMetadata ?? {};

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

    // Compute a fresh live price from the SKU master — same path as the dashboard
    // Review & Pay and the admin IPD viewer, so the health report always matches.
    await ensureSkuMasterLoaded();
    const rawStack = clinicalEval.stack as { mandatory?: any[]; optional?: any[] } | null ?? null;
    const stack = rawStack ? { mandatory: rawStack.mandatory ?? [], optional: rawStack.optional ?? [] } : null;
    const livePricing = await resolveStackPricingFromExcel(
        stack,
        (ipd.pricing ?? null) as Record<string, unknown> | null,
    );

    const skuPricingLines = (livePricing?.skuPricingLines ?? []) as Array<{ skuName: string; tier: string; uveraaAmount: number }>;
    const optionalPricingLines = skuPricingLines
        .filter(l => l.tier === 'optional')
        .map(l => ({ skuName: l.skuName, uveraaAmount: l.uveraaAmount }));

    const kitPriceMRP: number | undefined =
        typeof livePricing?.finalMRP === 'number' && livePricing.finalMRP > 0
            ? livePricing.finalMRP
            : undefined;

    const approvalBlock = clinicalEval.doctorReport?.approvalBlock ?? {};

    const fullName = user.name || 'User';
    const { firstName, lastName } = splitName(fullName);

    const diet =
        questionnaire.dietType ||
        questionnaire.diet ||
        questionnaire.dietaryPattern ||
        'Not specified';

    const goals = formatGoals(
        questionnaire.goals ?? questionnaire.primaryGoal ?? questionnaire.mainGoal,
    );

    const city =
        questionnaire.city ||
        questionnaire.location ||
        questionnaire.cityOfResidence ||
        '';

    const approvalDate = formatDate(approvalBlock.approval_date);
    const reportDate = formatDate(approvalBlock.approval_date || new Date().toISOString());

    const doctorReportOverrides = (clinicalEval.doctorReportOverrides ?? {}) as Record<string, any>;
    // An empty override (report draft saved before the doctor's approval note existed)
    // must not mask the real approval note — fall back to it, same as the doctor's
    // report-editing UI does (see buildDoctorReportDraft).
    const rawDoctorNote: string = doctorReportOverrides.doctorNote || (clinicalEval.doctorNote as string | undefined) || '';
    // Light copy-edit pass — same meaning/clinical detail, just reads more professionally.
    const doctorNote = await enhanceDoctorNoteForReport(rawDoctorNote);

    const report = await generateUserReport({
        patientId: userId,
        patientName: fullName,
        patientFirstName: firstName,
        patientLastName: lastName,
        age: (() => {
            const fromUser = typeof user.age === 'number' && Number.isFinite(user.age) ? user.age : null;
            const fromQuestionnaire = questionnaire.age != null ? Number(questionnaire.age) : NaN;
            if (fromUser != null && fromUser > 0) return fromUser;
            if (Number.isFinite(fromQuestionnaire) && fromQuestionnaire > 0) return fromQuestionnaire;
            return 30;
        })(),
        gender: user.gender || questionnaire.gender || 'Male',
        diet,
        goals,
        reportDate,
        ipdSections: clinicalEval.ipdSections ?? [],
        ipdMetadata: { ...ipdMetadata, city },
        domainScores: bodyScores,
        bodyScore: bodyScores.overallScore ?? 0,
        stack,
        deficiencies,
        dietGuidance,
        optionalPricingLines: optionalPricingLines.length ? optionalPricingLines : undefined,
        kitPriceMRP,
        doctorApproval: {
            doctor_name: approvalBlock.doctor_name ?? 'Uveraa Clinical Team',
            approval_date: approvalDate,
            approval_status: approvalBlock.approval_status ?? 'APPROVED',
            user_report_released: true,
        },
        doctorNote,
    });

    if (!report) return { ok: false, reason: 'generateUserReport returned null' };

    const userReportPayload = JSON.parse(JSON.stringify({
        userReport: {
            sections: report.sections,
            htmlContent: report.htmlContent,
            generatedAt: new Date().toISOString(),
            templateVersion: 4,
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

    // WhatsApp PDF delivery — fire-and-forget so generation success isn't blocked by Meta/S3.
    void sendUserHealthReportNotification(userId);

    return { ok: true };
}
