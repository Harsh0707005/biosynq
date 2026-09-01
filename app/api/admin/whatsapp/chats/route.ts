import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';

export async function GET(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const search = (req.nextUrl.searchParams.get('search') || '').trim();

    let conversations: Array<{
        id: string;
        waPhoneNumber: string;
        user: { id: string; name: string; phoneNumber: string } | null;
        updatedAt: Date;
        adminLastReadMessageId?: string | null;
        messages?: Array<{
            id: string;
            direction: string;
            contentText: string | null;
            messageType: string;
            createdAt: Date;
        }>;
    }> = [];

    try {
        conversations = await prisma.whatsAppConversation.findMany({
            where: search
                ? {
                      OR: [
                          { waPhoneNumber: { contains: search } },
                          { user: { name: { contains: search, mode: 'insensitive' } } },
                          { user: { phoneNumber: { contains: search } } },
                      ],
                  }
                : undefined,
            include: {
                user: {
                    select: { id: true, name: true, phoneNumber: true },
                },
                messages: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    select: {
                        id: true,
                        direction: true,
                        contentText: true,
                        messageType: true,
                        templateName: true,
                        rawPayload: true,
                        createdAt: true,
                    },
                },
            },
            orderBy: { updatedAt: 'desc' },
            take: 100,
        });
    } catch {
        // Fallback for stale Prisma Client before regeneration/migration.
        conversations = await prisma.whatsAppConversation.findMany({
            where: search
                ? {
                      OR: [
                          { waPhoneNumber: { contains: search } },
                          { user: { name: { contains: search, mode: 'insensitive' } } },
                          { user: { phoneNumber: { contains: search } } },
                      ],
                  }
                : undefined,
            include: {
                user: {
                    select: { id: true, name: true, phoneNumber: true },
                },
            },
            orderBy: { updatedAt: 'desc' },
            take: 100,
        });
    }

    // For conversations with no linked user, do a bulk lookup by phone to enrich the response
    // and opportunistically write the userId back to the DB so subsequent loads are free.
    const unlinked = conversations.filter((c) => !c.user);
    if (unlinked.length > 0) {
        const waPhones = unlinked.map((c) => c.waPhoneNumber);
        const candidateToConvId = new Map<string, string>();
        for (const conv of unlinked) {
            candidateToConvId.set(conv.waPhoneNumber, conv.id);
            for (const candidate of buildPhoneCandidates(conv.waPhoneNumber)) {
                candidateToConvId.set(candidate, conv.id);
            }
        }
        const allCandidates = [...new Set(candidateToConvId.keys())];

        const matchedUsers = await prisma.user.findMany({
            where: {
                OR: [
                    { phoneNumber: { in: allCandidates } },
                    { whatsappNumber: { in: waPhones } },
                ],
            },
            select: { id: true, name: true, phoneNumber: true, whatsappNumber: true },
        });

        const convIdToUser = new Map<string, { id: string; name: string; phoneNumber: string }>();
        for (const u of matchedUsers) {
            if (u.whatsappNumber) {
                const conv = unlinked.find((c) => c.waPhoneNumber === u.whatsappNumber);
                if (conv && !convIdToUser.has(conv.id)) convIdToUser.set(conv.id, u);
            }
            const convId = candidateToConvId.get(u.phoneNumber);
            if (convId && !convIdToUser.has(convId)) convIdToUser.set(convId, u);
        }

        for (const conv of conversations) {
            if (!conv.user) {
                const found = convIdToUser.get(conv.id);
                if (found) (conv as typeof conv & { user: typeof found }).user = found;
            }
        }

        // Write the links back to DB so future loads don't need this extra query
        if (convIdToUser.size > 0) {
            await Promise.allSettled(
                [...convIdToUser.entries()].map(([convId, u]) =>
                    prisma.whatsAppConversation.update({
                        where: { id: convId },
                        data: { userId: u.id },
                    })
                )
            );
        }
    }

    // Sort by latest message time (sent or received), not conversation.updatedAt —
    // presence heartbeats and opportunistic user linking bump updatedAt and would
    // otherwise jump an open chat to the top of the list.
    const sorted = [...conversations].sort((a, b) => {
        const aTime = a.messages?.[0]?.createdAt
            ? new Date(a.messages[0].createdAt).getTime()
            : new Date(a.updatedAt).getTime();
        const bTime = b.messages?.[0]?.createdAt
            ? new Date(b.messages[0].createdAt).getTime()
            : new Date(b.updatedAt).getTime();
        return bTime - aTime;
    });

    return NextResponse.json({
        conversations: sorted.map((conversation) => ({
            id: conversation.id,
            waPhoneNumber: conversation.waPhoneNumber,
            user: conversation.user,
            latestMessage: conversation.messages?.[0] || null,
            adminLastReadMessageId: conversation.adminLastReadMessageId ?? null,
            updatedAt: conversation.updatedAt,
            lastMessageAt: conversation.messages?.[0]?.createdAt ?? conversation.updatedAt,
        })),
    });
}
