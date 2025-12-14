import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

export async function POST(request: NextRequest) {
    try {
        const { phoneNumber } = await request.json();

        if (!phoneNumber) {
            return NextResponse.json(
                { error: 'Phone number is required' },
                { status: 400 }
            );
        }

        // Check if user exists
        const user = await prisma.user.findUnique({
            where: { phoneNumber },
            select: { id: true },
        });

        return NextResponse.json({
            exists: !!user,
        });
    } catch (error: any) {
        console.error('Error checking phone:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}
