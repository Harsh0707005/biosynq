import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

export async function GET() {
    try {
        const responses = await prisma.secondaryQuizResponse.findMany();
        return NextResponse.json({
            count: responses.length,
            responses
        });
    } catch (e) {
        return NextResponse.json({ error: String(e) });
    }
}
