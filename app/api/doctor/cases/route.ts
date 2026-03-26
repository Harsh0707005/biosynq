import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const DOCTOR_PASSWORD = process.env.DOCTOR_PASSWORD || 'uveraa-doctor-2024';
const COOKIE_NAME = 'doctor_session';

function isDoctorAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(DOCTOR_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function GET() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isDoctorAuthed(token)) {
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
