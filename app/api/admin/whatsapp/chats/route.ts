import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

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
                    select: { id: true, direction: true, contentText: true, messageType: true, createdAt: true },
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

    return NextResponse.json({
        conversations: conversations.map((conversation) => ({
            id: conversation.id,
            waPhoneNumber: conversation.waPhoneNumber,
            user: conversation.user,
            latestMessage: conversation.messages?.[0] || null,
            updatedAt: conversation.updatedAt,
        })),
    });
}
