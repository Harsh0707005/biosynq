import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';
import { getAdminApproval, isIpdVisibleToDoctor } from '@/lib/ipd/adminApproval';

export async function GET() {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Keep a single doctor case per user: always use the latest IPD version.
    const latestPerUser = await prisma.iPD.groupBy({
        by: ['userId'],
        _max: { version: true },
    });

    if (latestPerUser.length === 0) {
        return NextResponse.json({ cases: [] });
    }

    const latestWhere = {
        OR: latestPerUser
            .filter(row => row._max.version != null)
            .map(row => ({
                userId: row.userId,
                version: row._max.version!,
            })),
    };

    const cases = await prisma.iPD.findMany({
        where: {
            ...latestWhere,
            // Includes post-approval lifecycle states so a doctor-approved case stays
            // visible under "Completed" after admin releases it to the user and it
            // moves through the subscription cycle — previously it vanished from the
            // doctor panel entirely once the state left DOCTOR_APPROVED.
            state: {
                in: [
                    'STACK_GENERATED',
                    'DOCTOR_APPROVED',
                    'ESCALATION_PENDING',
                    'ADMIN_APPROVED',
                    'ACTIVE_CYCLE',
                    'REVIEW_WINDOW',
                    'PAUSED',
                    'TERMINATED',
                ],
            },
        },
        orderBy: { createdAt: 'asc' }, // oldest pending latest-case first
        include: {
            user: { select: { id: true, name: true, age: true, gender: true, phoneNumber: true } },
        },
    });

    const visibleCases = cases.filter((ipd) =>
        isIpdVisibleToDoctor({ state: ipd.state, clinicalEvaluation: ipd.clinicalEvaluation }),
    );

    return NextResponse.json({
        cases: visibleCases.map((ipd) => ({
            id: ipd.id,
            userId: ipd.userId,
            userName: ipd.user.name,
            userAge: ipd.user.age,
            userGender: ipd.user.gender,
            version: ipd.version,
            state: ipd.state,
            reportType: ipd.reportType,
            createdAt: ipd.createdAt,
            updatedAt: ipd.updatedAt,
            adminApprovedAt: getAdminApproval(ipd.clinicalEvaluation).adminApprovedAt,
            // Only non-pricing layers exposed
            questionnaire: ipd.questionnaire,
            secondaryQuestionnaire: ipd.secondaryQuestionnaire,
            labs: ipd.labs,
            bodyScores: ipd.bodyScores,
            clinicalEvaluation: ipd.clinicalEvaluation,
            nutrientPlan: ipd.nutrientPlan,
        })),
    });
}
