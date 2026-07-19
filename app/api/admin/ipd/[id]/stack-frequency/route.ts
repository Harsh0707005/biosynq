import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { Prisma } from '@prisma/client';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { parseOrderStickerAssets } from '@/lib/ops/stickerAssets';
import { enqueueStickerGeneration } from '@/lib/ops/stickerGenerationWorker';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';

interface FrequencyUpdate {
    skuCode: string;
    tier?: 'mandatory' | 'optional';
    frequency: string;
}

/** Ops statuses where the kit has not shipped yet — docs/stickers can still change. */
const ACTIVE_OPS_STATUSES = [
    'NEW',
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    // Legacy intermediates still editable until shipped
    'PRINTED',
    'PACKING',
    'QC_PASSED',
    'INVOICED',
    'completed',
    'processing',
];

function normalizeUpdates(raw: unknown): FrequencyUpdate[] | null {
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const updates: FrequencyUpdate[] = [];
    for (const entry of raw) {
        if (!entry || typeof entry !== 'object') return null;
        const o = entry as Record<string, unknown>;
        const skuCode = String(o.skuCode ?? '').trim();
        const frequency = String(o.frequency ?? '').trim();
        if (!skuCode || !frequency || frequency.length > 160) return null;
        const tier = o.tier === 'mandatory' || o.tier === 'optional' ? o.tier : undefined;
        updates.push({ skuCode, tier, frequency });
    }
    return updates;
}

function applyFrequencyToItems(
    items: unknown[],
    tier: 'mandatory' | 'optional',
    updates: FrequencyUpdate[],
    applied: { skuCode: string; tier: string; oldFrequency: string; newFrequency: string }[] | null,
): unknown[] {
    return items.map((raw) => {
        if (!raw || typeof raw !== 'object') return raw;
        const item = raw as OpsStackItem;
        const skuCode = String(item.skuCode ?? '').trim().toUpperCase();
        const update = updates.find(
            (u) => u.skuCode.toUpperCase() === skuCode && (u.tier == null || u.tier === tier),
        );
        if (!update) return raw;
        applied?.push({
            skuCode: update.skuCode,
            tier,
            oldFrequency: String(item.frequency ?? item.timing ?? ''),
            newFrequency: update.frequency,
        });
        // timing mirrors frequency so downstream inferTimingSlot / enrich reads the new value
        return { ...item, frequency: update.frequency, timing: update.frequency };
    });
}

// POST /api/admin/ipd/[id]/stack-frequency
// body: { updates: [{ skuCode, tier?, frequency }] }
// Allowed in any IPD state (including after release) — frequency is an ops-facing
// field and must stay editable once the kit enters fulfilment.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => null);
    const updates = normalizeUpdates((body as Record<string, unknown> | null)?.updates);
    if (!updates) {
        return NextResponse.json(
            { error: 'updates must be a non-empty array of { skuCode, frequency }' },
            { status: 400 },
        );
    }

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const stack = ce.stack as { mandatory?: unknown[]; optional?: unknown[] } | undefined;
    if (!stack || !Array.isArray(stack.mandatory)) {
        return NextResponse.json({ error: 'IPD has no supplement stack to update' }, { status: 400 });
    }

    await ensureSkuMasterLoaded();

    // ── 1. Update the IPD stack ──────────────────────────────────────────
    const applied: { skuCode: string; tier: string; oldFrequency: string; newFrequency: string }[] = [];
    const newStack = enrichStack({
        mandatory: applyFrequencyToItems(stack.mandatory ?? [], 'mandatory', updates, applied),
        optional: applyFrequencyToItems(
            Array.isArray(stack.optional) ? stack.optional : [],
            'optional',
            updates,
            applied,
        ),
    });

    if (applied.length === 0) {
        return NextResponse.json({ error: 'No stack items matched the given SKU codes' }, { status: 400 });
    }

    const updatedCE: Prisma.InputJsonValue = JSON.parse(
        JSON.stringify({ ...ce, stack: newStack }),
    );
    await prisma.iPD.update({ where: { id }, data: { clinicalEvaluation: updatedCE } });

    // ── 2. Propagate to unshipped paid orders' stack snapshots ───────────
    const orders = await prisma.order.findMany({
        where: {
            userId: ipd.userId,
            status: { in: ACTIVE_OPS_STATUSES },
            paidStackSnapshot: { not: Prisma.AnyNull },
        },
        select: { id: true, paidStackSnapshot: true, stickerAssets: true },
    });

    let ordersUpdated = 0;
    let stickersRegenerating = 0;
    for (const order of orders) {
        const snap = order.paidStackSnapshot as Record<string, unknown> | null;
        if (!snap || !Array.isArray(snap.mandatory)) continue;

        const touched: typeof applied = [];
        const enriched = enrichStack({
            mandatory: applyFrequencyToItems(snap.mandatory, 'mandatory', updates, touched),
            optional: applyFrequencyToItems(
                Array.isArray(snap.optional) ? snap.optional : [],
                'optional',
                updates,
                touched,
            ),
        });
        if (touched.length === 0) continue;

        const nextSnapshot: Prisma.InputJsonValue = JSON.parse(
            JSON.stringify({
                ...snap,
                mandatory: enriched.mandatory.map((i) => ({ ...i, tier: 'mandatory' })),
                optional: enriched.optional.map((i) => ({ ...i, tier: 'optional' })),
            }),
        );
        await prisma.order.update({
            where: { id: order.id },
            data: { paidStackSnapshot: nextSnapshot },
        });
        ordersUpdated++;

        // Sticker PDFs are persisted in S3 — regenerate any that were already built.
        // Outer-box stickers, pick sheets and packing excels render on demand from
        // the snapshot, so they pick up the new frequency automatically.
        const assets = parseOrderStickerAssets(order.stickerAssets);
        const combined = assets.combined;
        if (combined && (combined.status === 'ready' || combined.status === 'failed')) {
            const result = await enqueueStickerGeneration(order.id);
            if (result.started) stickersRegenerating++;
        }
    }

    // ── 3. Audit log ─────────────────────────────────────────────────────
    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'admin',
            action: 'stack_edit',
            summary: `Frequency updated for ${applied.length} SKU${applied.length === 1 ? '' : 's'} (${applied.map((a) => a.skuCode).join(', ')}); ${ordersUpdated} ops order${ordersUpdated === 1 ? '' : 's'} synced, ${stickersRegenerating} sticker set${stickersRegenerating === 1 ? '' : 's'} regenerating`,
            diff: JSON.parse(JSON.stringify({ changes: applied, ordersUpdated, stickersRegenerating })) as Prisma.InputJsonValue,
        },
    });

    return NextResponse.json({
        success: true,
        stack: newStack,
        changes: applied,
        ordersUpdated,
        stickersRegenerating,
    });
}
