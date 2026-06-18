import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rules = await prisma.whatsAppFaqRule.findMany({
        orderBy: [{ category: 'asc' }, { order: 'asc' }],
    });

    return NextResponse.json({ rules });
}

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const category = body?.category === 'ESCALATION' ? 'ESCALATION' : 'FAQ';
    const replyText = String(body?.replyText ?? '').trim();
    const keywords = Array.isArray(body?.keywords) ? body.keywords.filter((k: unknown) => typeof k === 'string') : [];

    if (!replyText || keywords.length === 0) {
        return NextResponse.json({ error: 'replyText and at least one keyword are required' }, { status: 400 });
    }

    const key = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const quickReplyButtons = Array.isArray(body?.quickReplyButtons)
        ? body.quickReplyButtons.filter((b: unknown) => typeof (b as { title?: unknown })?.title === 'string').slice(0, 3)
        : undefined;

    const rule = await prisma.whatsAppFaqRule.create({
        data: {
            key,
            category,
            order: Number(body?.order ?? 0),
            keywords,
            excludeKeywords: Array.isArray(body?.excludeKeywords) ? body.excludeKeywords : undefined,
            replyText,
            isActive: body?.isActive !== false,
            escalationPriority: body?.escalationPriority || null,
            escalationSlaMinutes: body?.escalationSlaMinutes != null ? Number(body.escalationSlaMinutes) : null,
            noHumanFlag: Boolean(body?.noHumanFlag),
            phaseMin: body?.phaseMin != null ? Number(body.phaseMin) : null,
            phaseMax: body?.phaseMax != null ? Number(body.phaseMax) : null,
            quickReplyButtons: quickReplyButtons ?? undefined,
        },
    });

    return NextResponse.json({ rule });
}
