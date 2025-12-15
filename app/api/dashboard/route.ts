import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            include: {
                bloodReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
                secondaryQuizResponses: true,
                consultations: {
                    where: {
                        status: { not: 'cancelled' }
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
                quizResponses: {
                    where: { section: 'lifestyle' }, // Primary quiz
                    take: 1,
                }
            },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // 1. Analyze Blood Report Status
        let bloodTestStatus = 'pending'; // pending, scheduled, uploaded, analyzed
        let bloodTestDate = null;

        if (user.bloodReports.length > 0) {
            const report = user.bloodReports[0];
            bloodTestStatus = report.status;
            if (report.reportType === 'thyrocare' && report.appointmentDate) {
                bloodTestDate = report.appointmentDate;
            }
        }

        // 2. Analyze Secondary Quiz Progress
        const requiredCategories = ['diet', 'activity', 'medical', 'lifestyle'];

        console.log('Dashboard Debug - User ID:', session.userId);
        console.log('Dashboard Debug - Raw Responses:', user.secondaryQuizResponses.length, user.secondaryQuizResponses.map(r => r.category));

        const completedCategories = new Set(
            user.secondaryQuizResponses.map(r => r.category)
        );
        const secondaryCompletionPercentage = Math.round(
            (completedCategories.size / requiredCategories.length) * 100
        );

        // 3. Analyze Consultation
        let consultationStatus = 'none'; // none, booked, completed
        let consultationDate = null;
        if (user.consultations.length > 0) {
            const consultation = user.consultations[0];
            consultationStatus = 'booked'; // simplified for now
            consultationDate = consultation.preferredDate;
        }

        return NextResponse.json({
            userName: user.name,
            bloodTest: {
                status: bloodTestStatus,
                date: bloodTestDate,
                isCompleted: bloodTestStatus === 'uploaded' || bloodTestStatus === 'analyzed' || bloodTestStatus === 'scheduled',
            },
            secondaryQuiz: {
                progress: secondaryCompletionPercentage,
                isCompleted: secondaryCompletionPercentage === 100,
            },
            consultation: {
                status: consultationStatus,
                date: consultationDate,
                isBooked: consultationStatus !== 'none',
            },
            hasPrimaryReport: true // Assumed true if they reached dashboard via paid flow
        });

    } catch (error) {
        console.error('Error serving dashboard data:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
