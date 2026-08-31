import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

export async function GET() {
    const promoCodes = await prisma.promoCode.findMany({
        where: { isActive: true, maxUses: null },
        orderBy: { createdAt: 'desc' },
        select: {
            code: true,
            type: true,
            value: true,
        },
    });

    return NextResponse.json({ promoCodes });
}
