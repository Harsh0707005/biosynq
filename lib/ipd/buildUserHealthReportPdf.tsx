import React from 'react';
import { renderToBuffer } from '@react-pdf/renderer';
import { prisma } from '@/lib/prisma/db';
import { ReportDocument } from '@/lib/pdf/ReportTemplate';

export interface UserHealthReportPdf {
    bytes: Buffer;
    filename: string;
}

/**
 * Same PDF the user already downloads from `/api/report/download`
 * (and that matches the HealthReport data shown on the dashboard).
 */
export async function buildUserHealthReportPdf(userId: string): Promise<UserHealthReportPdf | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            secondaryQuizResponses: true,
            bloodReports: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
    });
    if (!user) return null;

    const report = await prisma.healthReport.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: { user: true },
    });
    if (!report) return null;

    const secondaryProfile: Record<string, unknown> = {};
    for (const r of user.secondaryQuizResponses) {
        secondaryProfile[r.category] = r.answer;
    }

    let bloodTest: { status: string; date: string | null; appointmentId?: string } | undefined;
    if (user.bloodReports.length > 0) {
        const br = user.bloodReports[0];
        bloodTest = {
            status: br.status,
            date: br.appointmentDate ? br.appointmentDate.toISOString() : null,
            appointmentId: br.appointmentId || undefined,
        };
    }

    const rawPlan = report.nutrientPlan as unknown;
    // After the HTML health report is stored, nutrientPlan becomes `{ userReport: {...} }`
    // rather than the older NutrientRecommendation[]. Only pass an array through to the PDF.
    const nutrientPlan = Array.isArray(rawPlan) ? rawPlan : [];
    const deficiencies = Array.isArray(report.deficiencies) ? report.deficiencies : [];

    const reportData = {
        userName: report.user.name,
        reportDate: report.createdAt.toLocaleDateString(),
        scores: {
            energyScore: report.energyScore ?? 0,
            sleepScore: report.sleepScore ?? 0,
            stressScore: report.stressScore ?? 0,
            gutScore: report.gutScore ?? 0,
            skinHairScore: report.skinHairScore ?? 0,
            hormonalScore: report.hormonalScore ?? 0,
            overallScore: report.overallScore ?? 0,
        },
        deficiencies: deficiencies as unknown as React.ComponentProps<typeof ReportDocument>['deficiencies'],
        nutrientPlan: nutrientPlan as unknown as React.ComponentProps<typeof ReportDocument>['nutrientPlan'],
        secondaryProfile,
        bloodTest,
    };

    const bytes = await renderToBuffer(<ReportDocument {...reportData} />);
    const safeName = report.user.name.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_') || 'User';

    return {
        bytes: Buffer.from(bytes),
        filename: `Uveraa_Health_Report_${safeName}.pdf`,
    };
}
