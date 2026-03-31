import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { checkReadiness, runAutoGeneratePipeline } from '@/lib/ipd/autoGeneratePipeline';

/**
 * Admin API for updating blood report status
 * Used to track: pending → scheduled → sample_collected → processing → completed
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // TODO: Add admin role check

        const { reportId, status, results } = await req.json();

        if (!reportId || !status) {
            return NextResponse.json({ error: 'Report ID and status are required' }, { status: 400 });
        }

        const updateData: any = {
            status,
            updatedAt: new Date(),
        };

        // Set timestamps based on status
        if (status === 'sample_collected') {
            updateData.sampleCollectedAt = new Date();
        } else if (status === 'processing') {
            updateData.processingStartedAt = new Date();
        } else if (status === 'completed' || status === 'analyzed') {
            updateData.completedAt = new Date();
            if (results) {
                updateData.results = results; // Store blood marker values
            }
        }

        const report = await prisma.bloodReport.update({
            where: { id: reportId },
            data: updateData,
        });

        // If blood report is completed, trigger auto-generation pipeline
        if (status === 'completed' || status === 'analyzed') {
            checkReadiness(report.userId).then(({ ready }) => {
                if (ready) {
                    console.log(`[BloodReport Update] Triggering auto-pipeline for user ${report.userId.slice(-8)}`);
                    runAutoGeneratePipeline(report.userId).then(result => {
                        console.log(`[BloodReport Update] Pipeline result:`, result);
                    }).catch(err => console.error('[BloodReport Update] Pipeline error:', err));
                }
            }).catch(err => console.error('[BloodReport Update] Readiness check error:', err));
        }

        return NextResponse.json({
            success: true,
            report: {
                id: report.id,
                status: report.status,
            },
        });

    } catch (error) {
        console.error('Blood Report Update Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

