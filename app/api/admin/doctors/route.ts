import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { hash } from 'bcryptjs';
import { Prisma } from '@prisma/client';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function GET() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const doctors = await prisma.doctor.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            registrationNumber: true,
            isActive: true,
            createdAt: true,
        },
    });

    return NextResponse.json({ doctors });
}

export async function POST(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await req.json();
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const emailRaw = typeof body?.email === 'string' ? body.email.trim() : '';
        const password = typeof body?.password === 'string' ? body.password : '';
        const email = emailRaw.toLowerCase();
        const phoneDigits = typeof body?.phone === 'string' ? body.phone.trim() : '';
        const registrationNumber =
            typeof body?.registrationNumber === 'string' ? body.registrationNumber.trim() : '';

        if (!name || !email || !password) {
            return NextResponse.json({ error: 'name, email and password are required' }, { status: 400 });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 });
        }

        if (password.length < 8) {
            return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
        }

        if (phoneDigits && !/^\d{10}$/.test(phoneDigits)) {
            return NextResponse.json({ error: 'Phone number must be exactly 10 digits' }, { status: 400 });
        }

        const passwordHash = await hash(password, 10);

        const createdDoctor = await prisma.doctor.create({
            data: {
                name,
                email,
                phone: phoneDigits ? `+91${phoneDigits}` : null,
                registrationNumber: registrationNumber || null,
                passwordHash,
            },
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                registrationNumber: true,
                isActive: true,
                createdAt: true,
            },
        });

        return NextResponse.json({ success: true, doctor: createdDoctor }, { status: 201 });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            return NextResponse.json({ error: 'A doctor with this email already exists' }, { status: 409 });
        }
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
