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
    const key = String(body?.key ?? '').trim();
    const category = body?.category === 'ESCALATION' ? 'ESCALATION' : 'FAQ';
    const replyText = String(body?.replyText ?? '').trim();
    const keywords = Array.isArray(body?.keywords) ? body.keywords.filter((k: unknown) => typeof k === 'string') : [];

    if (!key || !replyText || keywords.length === 0) {
        return NextResponse.json({ error: 'key, replyText, and at least one keyword are required' }, { status: 400 });
    }

    const existing = await prisma.whatsAppFaqRule.findUnique({ where: { key } });
    if (existing) {
        return NextResponse.json({ error: 'A rule with this key already exists' }, { status: 409 });
    }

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
        },
    });

    return NextResponse.json({ rule });
}
