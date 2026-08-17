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

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    try {
        const body = await req.json();
        const updateData: Prisma.DoctorUpdateInput = {};

        if (typeof body.name === 'string') {
            const name = body.name.trim();
            if (!name) return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
            updateData.name = name;
        }

        if (typeof body.email === 'string') {
            const email = body.email.trim().toLowerCase();
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
            }
            updateData.email = email;
        }

        if (typeof body.password === 'string') {
            if (body.password.length < 8) {
                return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
            }
            updateData.passwordHash = await hash(body.password, 10);
        }

        if (typeof body.isActive === 'boolean') {
            updateData.isActive = body.isActive;
        }

        if (typeof body.phone === 'string') {
            const digits = body.phone.trim();
            if (digits === '') {
                updateData.phone = null;
            } else {
                if (!/^\d{10}$/.test(digits)) {
                    return NextResponse.json({ error: 'Phone number must be exactly 10 digits' }, { status: 400 });
                }
                updateData.phone = `+91${digits}`;
            }
        }

        if (typeof body.registrationNumber === 'string') {
            const registrationNumber = body.registrationNumber.trim();
            updateData.registrationNumber = registrationNumber || null;
        }

        if (Object.keys(updateData).length === 0) {
            return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
        }

        const doctor = await prisma.doctor.update({
            where: { id },
            data: updateData,
            select: { id: true, name: true, email: true, phone: true, registrationNumber: true, isActive: true, createdAt: true },
        });

        return NextResponse.json({ success: true, doctor });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2002') {
                return NextResponse.json({ error: 'A doctor with this email already exists' }, { status: 409 });
            }
            if (error.code === 'P2025') {
                return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });
            }
        }
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    try {
        await prisma.doctor.delete({ where: { id } });
        return NextResponse.json({ success: true });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });
        }
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
