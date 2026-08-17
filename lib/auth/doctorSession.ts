import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';

export const DOCTOR_COOKIE_NAME = 'doctor_session';

function signDoctorToken(doctorId: string, passwordHash: string): string {
    return createHash('sha256')
        .update(`${doctorId}.${passwordHash}.${process.env.NEXTAUTH_SECRET || 'uveraa-secret'}`)
        .digest('hex');
}

export function createDoctorSessionToken(doctorId: string, passwordHash: string): string {
    const signature = signDoctorToken(doctorId, passwordHash);
    return `${doctorId}.${signature}`;
}

export async function getAuthenticatedDoctor() {
    const cookieStore = await cookies();
    const token = cookieStore.get(DOCTOR_COOKIE_NAME)?.value;
    if (!token) return null;

    const splitAt = token.indexOf('.');
    if (splitAt === -1) return null;

    const doctorId = token.slice(0, splitAt);
    const signature = token.slice(splitAt + 1);
    if (!doctorId || !signature) return null;

    const doctor = await prisma.doctor.findUnique({
        where: { id: doctorId },
        select: { id: true, email: true, name: true, registrationNumber: true, passwordHash: true, isActive: true },
    });
    if (!doctor || !doctor.isActive) return null;

    const expectedSignature = signDoctorToken(doctor.id, doctor.passwordHash);
    if (signature !== expectedSignature) return null;

    return doctor;
}
