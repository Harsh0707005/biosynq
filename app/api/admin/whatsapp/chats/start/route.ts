import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates, normalizePhoneToE164 } from '@/lib/whatsapp/phone';

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const rawPhone = String(body?.phone ?? '').trim();
    const rawName = String(body?.name ?? '').trim();
    const normalized = normalizePhoneToE164(rawPhone);
    if (!normalized) {
        return NextResponse.json({ error: 'Please enter a valid phone number' }, { status: 400 });
    }

    const existing = await prisma.whatsAppConversation.findUnique({
        where: { waPhoneNumber: normalized },
        select: { id: true },
    });

    if (existing) {
        return NextResponse.json({ conversationId: existing.id, waPhoneNumber: normalized });
    }

    const userCandidates = buildPhoneCandidates(rawPhone);
    let linkedUser = userCandidates.length
        ? await prisma.user.findFirst({
              where: { phoneNumber: { in: userCandidates } },
              select: { id: true },
          })
        : null;

    if (!linkedUser && rawName) {
        const createdUser = await prisma.user.create({
            data: {
                name: rawName,
                phoneNumber: normalized,
                whatsappNumber: normalized,
                hasCompletedOnboarding: false,
            },
            select: { id: true },
        });
        linkedUser = createdUser;
    }

    const conversation = await prisma.whatsAppConversation.create({
        data: {
            waPhoneNumber: normalized,
            state: 'completed',
            userId: linkedUser?.id || null,
        },
        select: { id: true },
    });

    return NextResponse.json({ conversationId: conversation.id, waPhoneNumber: normalized });
}
