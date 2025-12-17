import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const responses = await prisma.secondaryQuizResponse.findMany({
            where: {
                userId: session.userId,
            },
        });

        // Transform array to object keyed by category for easier frontend consumption
        // structure: { diet: { ...answers }, activity: { ...answers } }
        const formattedData: Record<string, any> = {};

        responses.forEach(r => {
            if (r.category && r.answer) {
                // If the answer is stored as a JSON object, we might want to merge it
                // Logic depends on how 'save' stores it. 
                // Based on DietNutrition.tsx, 'save' sends the whole form data as 'answer'.
                // So r.answer *is* the form data for that category.
                formattedData[r.category] = r.answer;
            }
        });

        return NextResponse.json({ data: formattedData });

    } catch (error) {
        console.error('Error fetching secondary quiz data:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
