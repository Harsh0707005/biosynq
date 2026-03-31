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
                questionnaireResponse: {
                    select: { responses: true },
                },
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
                    where: { section: 'lifestyle' },
                },
                healthReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
                orders: {
                    orderBy: { createdAt: 'desc' },
                },
            },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // 1. Analyze Blood Report Status
        let bloodTestStatus = 'pending';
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
        const completedCategories = new Set(
            user.secondaryQuizResponses.map(r => r.category)
        );
        const secondaryCompletionPercentage = Math.round(
            (completedCategories.size / requiredCategories.length) * 100
        );

        // 3. Analyze Consultation
        let consultationStatus = 'none';
        let consultationDate = null;
        if (user.consultations.length > 0) {
            const consultation = user.consultations[0];
            consultationStatus = 'booked';
            consultationDate = consultation.preferredDate;
        }

        // 4. Get Health Report Data
        let reportData = null;
        if (user.healthReports.length > 0) {
            const report = user.healthReports[0];
            reportData = {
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
            };
        }

        // 5. Get Quiz Responses for Health Profile
        const quizResponsesMap: Record<string, any> = {};
        user.quizResponses.forEach((r: any) => {
            quizResponsesMap[r.questionId] = r.answer;
        });

        // Goals may exist only on QuestionnaireResponse (older signups); merge if missing from QuizResponse
        const qnr = user.questionnaireResponse?.responses;
        if (qnr && typeof qnr === 'object' && qnr !== null) {
            const raw = qnr as Record<string, unknown>;
            if (quizResponsesMap.goals === undefined && raw.goals && typeof raw.goals === 'object') {
                quizResponsesMap.goals = raw.goals;
            }
            if (
                quizResponsesMap.primary_goal === undefined &&
                typeof raw.primaryGoal === 'string' &&
                raw.primaryGoal.trim().length > 0
            ) {
                quizResponsesMap.primary_goal = raw.primaryGoal;
            }
        }

        // 6. Get Secondary Quiz Responses
        const secondaryResponses: Record<string, any> = {};
        user.secondaryQuizResponses.forEach((r: any) => {
            if (!secondaryResponses[r.category]) {
                secondaryResponses[r.category] = {};
            }
            secondaryResponses[r.category][r.questionId] = r.answer;
        });

        // 7. Get Orders/Kits
        const orders = user.orders.map((order: any) => ({
            id: order.id,
            status: order.status,
            createdAt: order.createdAt,
            amount: order.amount,
            trackingNumber: order.trackingNumber,
            labelPrinted: order.labelPrinted,
            dispatchedAt: order.dispatchedAt,
            deliveryDate: order.deliveryDate,
        }));

        return NextResponse.json({
            userName: user.name,
            bloodTest: {
                status: bloodTestStatus,
                date: bloodTestDate,
                isCompleted: bloodTestStatus === 'uploaded' || bloodTestStatus === 'analyzed' || bloodTestStatus === 'completed',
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
            report: reportData,
            quizResponses: quizResponsesMap,
            secondaryResponses,
            orders,
            hasPrimaryReport: user.healthReports.length > 0,
            enrolledFrom: user.createdAt,
        });

    } catch (error) {
        console.error('Error serving dashboard data:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
