import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { sendWhatsAppMessage } from '@/lib/whatsapp/sendWhatsapp';
import { prisma } from '@/lib/prisma/db';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const user = await prisma.user.findUnique({ where: { id: session.userId } });
        if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

        // Simulate WhatsApp Message
        await sendWhatsAppMessage(
            user.phoneNumber,
            'tracker_reminder',
            [user.name]
        );

        return NextResponse.json({ success: true, message: 'Reminder sent' });

    } catch (error) {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
