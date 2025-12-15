import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { category, questionId, answer } = await req.json();

        if (!category || !questionId || answer === undefined) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        await prisma.secondaryQuizResponse.create({
            data: {
                userId: session.userId,
                category,
                questionId,
                answer,
            },
        });

        return NextResponse.json({ success: true });

    } catch (error) {
        console.error('Save Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
