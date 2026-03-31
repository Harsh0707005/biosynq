import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';

export async function GET() {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Cases available for doctor review are IPDs in STACK_GENERATED state
    const cases = await prisma.iPD.findMany({
        where: {
            state: { in: ['STACK_GENERATED', 'DOCTOR_APPROVED'] },
        },
        orderBy: { createdAt: 'asc' }, // oldest first = highest priority
        include: {
            user: { select: { id: true, name: true, age: true, gender: true, phoneNumber: true } },
        },
    });

    return NextResponse.json({
        cases: cases.map((ipd) => ({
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
