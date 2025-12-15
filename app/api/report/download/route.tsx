import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { renderToStream } from '@react-pdf/renderer';
import { ReportDocument } from '@/lib/pdf/ReportTemplate';

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Get report ID from query string if available, otherwise latest
        const { searchParams } = new URL(req.url);
        const reportId = searchParams.get('reportId');

        let report;
        // Fetch User Data for Secondary Profile
        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            include: {
                secondaryQuizResponses: true,
                bloodReports: { orderBy: { createdAt: 'desc' }, take: 1 }
            }
        });

        if (reportId) {
            report = await prisma.healthReport.findUnique({
                where: { id: reportId },
                include: { user: true },
            });
        } else {
            report = await prisma.healthReport.findFirst({
                where: { userId: session.userId },
                orderBy: { createdAt: 'desc' },
                include: { user: true },
            });
        }

        if (!report || report.userId !== session.userId) {
            return NextResponse.json({ error: 'Report not found' }, { status: 404 });
        }

        // Structure Secondary Data
        const secondaryProfile: any = {};
        if (user?.secondaryQuizResponses) {
            user.secondaryQuizResponses.forEach(r => {
                secondaryProfile[r.category] = r.answer;
            });
        }

        // Structure Blood Data
        let bloodTest = undefined;
        if (user?.bloodReports && user.bloodReports.length > 0) {
            bloodTest = {
                status: user.bloodReports[0].status,
                date: user.bloodReports[0].appointmentDate ? user.bloodReports[0].appointmentDate.toISOString() : null,
                appointmentId: user.bloodReports[0].appointmentId || undefined
            };
        }

        // Prepare data for template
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
            deficiencies: (report.deficiencies as any) || [],
            nutrientPlan: (report.nutrientPlan as any) || [],
            secondaryProfile,
            bloodTest
        };

        // Render PDF to stream
        const stream = await renderToStream(<ReportDocument {...reportData} />);

        // Return stream as response
        return new NextResponse(stream as unknown as ReadableStream, {
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="MediPortal_Health_Report_${report.user.name.replace(/\s+/g, '_')}.pdf"`,
            },
        });

    } catch (error) {
        console.error('Error generating PDF:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
