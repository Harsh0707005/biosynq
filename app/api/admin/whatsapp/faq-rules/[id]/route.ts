import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();

    const data: Record<string, unknown> = {};
    if (body.category === 'ESCALATION' || body.category === 'FAQ') data.category = body.category;
    if (body.order != null) data.order = Number(body.order);
    if (Array.isArray(body.keywords)) data.keywords = body.keywords.filter((k: unknown) => typeof k === 'string');
    if (body.excludeKeywords !== undefined) {
        data.excludeKeywords = Array.isArray(body.excludeKeywords) ? body.excludeKeywords : null;
    }
    if (typeof body.replyText === 'string') data.replyText = body.replyText;
    if (typeof body.isActive === 'boolean') data.isActive = body.isActive;
    if (body.escalationPriority !== undefined) data.escalationPriority = body.escalationPriority || null;
    if (body.escalationSlaMinutes !== undefined) {
        data.escalationSlaMinutes = body.escalationSlaMinutes != null ? Number(body.escalationSlaMinutes) : null;
    }
    if (typeof body.noHumanFlag === 'boolean') data.noHumanFlag = body.noHumanFlag;
    if (body.phaseMin !== undefined) data.phaseMin = body.phaseMin != null ? Number(body.phaseMin) : null;
    if (body.phaseMax !== undefined) data.phaseMax = body.phaseMax != null ? Number(body.phaseMax) : null;
    if (body.quickReplyButtons !== undefined) {
        data.quickReplyButtons = Array.isArray(body.quickReplyButtons)
            ? body.quickReplyButtons.filter((b: unknown) => typeof (b as { title?: unknown })?.title === 'string').slice(0, 3)
            : null;
    }

    const rule = await prisma.whatsAppFaqRule.update({ where: { id }, data });
    return NextResponse.json({ rule });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    await prisma.whatsAppFaqRule.delete({ where: { id } });
    return NextResponse.json({ success: true });
}
