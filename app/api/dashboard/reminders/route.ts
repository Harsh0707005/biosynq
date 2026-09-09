import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

// Profile setting — master switch for all WhatsApp reminders (medicine reminders +
// adherence check-ins). Turning it off stops every reminder send for this user.
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        if (typeof body?.enabled !== 'boolean') {
            return NextResponse.json({ error: 'enabled must be a boolean' }, { status: 400 });
        }

        // Keep the WhatsApp opt-in flag in step with the switch so the two never disagree
        // (the "Not Now" WhatsApp reply tells users to enable reminders from here).
        const user = await prisma.user.update({
            where: { id: session.userId },
            data: {
                whatsappRemindersEnabled: body.enabled,
                remindersEnabled: body.enabled,
                reminderOptInAt: new Date(),
            },
            select: { whatsappRemindersEnabled: true },
        });

        return NextResponse.json({
            success: true,
            whatsappRemindersEnabled: user.whatsappRemindersEnabled,
        });
    } catch (error) {
        console.error('Error updating WhatsApp reminders preference:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
