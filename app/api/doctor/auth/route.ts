import { NextRequest, NextResponse } from 'next/server';
import { compare } from 'bcryptjs';
import { prisma } from '@/lib/prisma/db';
import {
    createDoctorSessionToken,
    DOCTOR_COOKIE_NAME,
    getAuthenticatedDoctor,
} from '@/lib/auth/doctorSession';

export async function POST(req: NextRequest) {
    try {
        const { email, password } = await req.json();
        const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

        if (!normalizedEmail || !password) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const doctor = await prisma.doctor.findUnique({
            where: { email: normalizedEmail },
            select: { id: true, passwordHash: true, isActive: true },
        });

        if (!doctor || !doctor.isActive) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const ok = await compare(password, doctor.passwordHash);
        if (!ok) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const token = createDoctorSessionToken(doctor.id, doctor.passwordHash);
        const response = NextResponse.json({ success: true });
        response.cookies.set(DOCTOR_COOKIE_NAME, token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7,
            path: '/',
        });
        return response;
    } catch {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function GET() {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    return NextResponse.json({
        authenticated: true,
        doctor: {
            id: doctor.id,
            name: doctor.name,
            email: doctor.email,
            registrationNumber: doctor.registrationNumber,
        },
    });
}

export async function DELETE() {
    const response = NextResponse.json({ success: true });
    response.cookies.delete(DOCTOR_COOKIE_NAME);
    return response;
}
