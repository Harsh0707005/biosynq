import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Fetch the absolute latest report
        const report = await prisma.healthReport.findFirst({
            where: { userId: session.userId },
            orderBy: { createdAt: 'desc' },
            include: { user: { select: { name: true } } },
        });

        if (!report) {
            return NextResponse.json({ error: 'Report not found' }, { status: 404 });
        }

        // Return all data needed for Screen 13-16
        return NextResponse.json({
            userName: report.user.name,
            scores: {
                energyScore: report.energyScore,
                sleepScore: report.sleepScore,
                stressScore: report.stressScore,
                gutScore: report.gutScore,
                skinHairScore: report.skinHairScore,
                hormonalScore: report.hormonalScore,
                overallScore: report.overallScore,
            },
            deficiencies: report.deficiencies,
            nutrientPlan: report.nutrientPlan,
        });
    } catch (error) {
        console.error('Error fetching report:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
