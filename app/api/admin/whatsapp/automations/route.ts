import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { listWhatsAppTemplates } from '@/lib/whatsapp/templates';
import { AUTOMATION_REGISTRY, AUTOMATION_SCHEDULE } from '@/lib/whatsapp/journey/automationRegistry';

const DAY = 24 * 60 * 60 * 1000;

/**
 * The automation index plus what the system knows about each template: whether Meta has it
 * approved, and how often it has really gone out.
 */
export async function GET() {
    if (!(await getAdminSession())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const names = AUTOMATION_REGISTRY.map((e) => e.template).filter((t): t is string => Boolean(t));
    const since7 = new Date(Date.now() - 7 * DAY);

    const [metaResult, last7, lastSent, totals] = await Promise.all([
        listWhatsAppTemplates().catch(() => ({ success: false as const, templates: undefined })),
        prisma.whatsAppMessage.groupBy({
            by: ['templateName'],
            where: { direction: 'OUTBOUND', templateName: { in: names }, createdAt: { gte: since7 } },
            _count: { _all: true },
        }),
        prisma.whatsAppMessage.groupBy({
            by: ['templateName'],
            where: { direction: 'OUTBOUND', templateName: { in: names } },
            _max: { createdAt: true },
        }),
        prisma.whatsAppMessage.groupBy({
            by: ['templateName', 'status'],
            where: { direction: 'OUTBOUND', templateName: { in: names }, createdAt: { gte: since7 } },
            _count: { _all: true },
        }),
    ]);

    const meta = new Map<string, { status: string; category: string }>();
    if (metaResult.success) {
        for (const t of metaResult.templates ?? []) {
            // A template can exist in several languages; the best status wins.
            const existing = meta.get(t.name);
            if (!existing || t.status === 'APPROVED') meta.set(t.name, { status: t.status, category: t.category });
        }
    }

    const sent7 = new Map(last7.map((r) => [r.templateName as string, r._count._all]));
    const lastAt = new Map(lastSent.map((r) => [r.templateName as string, r._max.createdAt]));
    const failed7 = new Map<string, number>();
    for (const r of totals) {
        if (r.templateName && /fail|error/i.test(r.status)) {
            failed7.set(r.templateName, (failed7.get(r.templateName) ?? 0) + r._count._all);
        }
    }

    return NextResponse.json({
        schedule: AUTOMATION_SCHEDULE,
        metaChecked: metaResult.success,
        automations: AUTOMATION_REGISTRY.map((e) => ({
            ...e,
            meta: e.template ? (meta.get(e.template) ?? null) : null,
            sentLast7Days: e.template ? (sent7.get(e.template) ?? 0) : null,
            failedLast7Days: e.template ? (failed7.get(e.template) ?? 0) : null,
            lastSentAt: e.template ? (lastAt.get(e.template)?.toISOString() ?? null) : null,
        })),
    });
}
