import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { Prisma } from '@prisma/client';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import {
    applyFinalMrpReductionToPricing,
    computeMandatoryRemovalPriceReduction,
} from '@/lib/pricing/removeMandatorySkuPricing';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { parseOrderStickerAssets } from '@/lib/ops/stickerAssets';
import { enqueueStickerGeneration } from '@/lib/ops/stickerGenerationWorker';

/** Ops statuses where the kit has not shipped yet — docs/stickers can still change. */
const ACTIVE_OPS_STATUSES = [
    'NEW',
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    'PRINTED',
    'PACKING',
    'QC_PASSED',
    'INVOICED',
    'completed',
    'processing',
];

function normalizeSkuCodes(raw: unknown): string[] | null {
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const codes: string[] = [];
    const seen = new Set<string>();
    for (const entry of raw) {
        const code = String(entry ?? '').trim();
        if (!code || code.length > 80) return null;
        const key = code.toUpperCase();
        if (seen.has(key)) continue;
        seen.add(key);
        codes.push(code);
    }
    return codes.length > 0 ? codes : null;
}

function itemSkuCode(raw: unknown): string {
    if (!raw || typeof raw !== 'object') return '';
    const o = raw as Record<string, unknown>;
    return String(o.skuCode ?? o.sku ?? '').trim();
}

function itemName(raw: unknown): string {
    if (!raw || typeof raw !== 'object') return '';
    const o = raw as Record<string, unknown>;
    return String(o.name ?? o.displayName ?? o.skuCode ?? o.sku ?? '').trim();
}

// POST /api/admin/ipd/[id]/remove-mandatory
// body: { skuCodes: string[] }
// Removes mandatory SKUs from the IPD stack and reduces stored finalMRP by each
// SKU's flat Uveraa add-on price (same formula as user deselect at checkout).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => null);
    const skuCodes = normalizeSkuCodes((body as Record<string, unknown> | null)?.skuCodes);
    if (!skuCodes) {
        return NextResponse.json(
            { error: 'skuCodes must be a non-empty array of SKU codes' },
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

    const removeKeys = new Set(skuCodes.map((c) => c.toUpperCase()));
    const removedItems = (stack.mandatory ?? []).filter((raw) =>
        removeKeys.has(itemSkuCode(raw).toUpperCase()),
    );
    if (removedItems.length === 0) {
        return NextResponse.json(
            { error: 'No mandatory stack items matched the given SKU codes' },
            { status: 400 },
        );
    }

    await ensureSkuMasterLoaded();
    const skuMaster = getSkuMaster();

    const storedP = (ipd.pricing ?? null) as Record<string, unknown> | null;
    const storedFinalMRP: number | null =
        typeof storedP?.finalMRP === 'number' && storedP.finalMRP > 0
            ? storedP.finalMRP
            : typeof storedP?.price === 'number' && storedP.price > 0
              ? (storedP.price as number)
              : null;

    const pricingResult = computeMandatoryRemovalPriceReduction(
        stack.mandatory ?? [],
        Array.isArray(stack.optional) ? stack.optional : [],
        skuCodes,
        skuMaster,
        storedFinalMRP,
    );

    const remainingMandatory = (stack.mandatory ?? []).filter(
        (raw) => !removeKeys.has(itemSkuCode(raw).toUpperCase()),
    );
    const newStack = enrichStack({
        mandatory: remainingMandatory,
        optional: Array.isArray(stack.optional) ? stack.optional : [],
    });

    const updatedCE: Prisma.InputJsonValue = JSON.parse(
        JSON.stringify({ ...ce, stack: newStack }),
    );
    const updatedPricing = applyFinalMrpReductionToPricing(
        storedP,
        pricingResult.newFinalMRP,
    );

    await prisma.iPD.update({
        where: { id },
        data: {
            clinicalEvaluation: updatedCE,
            pricing: updatedPricing as Prisma.InputJsonValue,
        },
    });

    // Propagate removal to unshipped paid orders' stack snapshots (packing / stickers).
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

        const beforeLen = snap.mandatory.length;
        const nextMandatory = snap.mandatory.filter(
            (raw) => !removeKeys.has(itemSkuCode(raw).toUpperCase()),
        );
        if (nextMandatory.length === beforeLen) continue;

        const enriched = enrichStack({
            mandatory: nextMandatory,
            optional: Array.isArray(snap.optional) ? snap.optional : [],
        });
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

        const assets = parseOrderStickerAssets(order.stickerAssets);
        const combined = assets.combined;
        if (combined && (combined.status === 'ready' || combined.status === 'failed')) {
            const result = await enqueueStickerGeneration(order.id);
            if (result.started) stickersRegenerating++;
        }
    }

    const removedSummary = removedItems.map((raw) => ({
        skuCode: itemSkuCode(raw),
        name: itemName(raw),
        uveraaAmount:
            pricingResult.removedLines.find(
                (l) => l.skuId.toUpperCase() === itemSkuCode(raw).toUpperCase(),
            )?.uveraaAmount ?? 0,
    }));

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'admin',
            action: 'stack_edit',
            summary: `Removed ${removedSummary.length} mandatory SKU${removedSummary.length === 1 ? '' : 's'} (${removedSummary.map((r) => r.skuCode || r.name).join(', ')}); kit MRP ₹${pricingResult.previousFinalMRP} → ₹${pricingResult.newFinalMRP} (−₹${Math.round(pricingResult.reduction)}); ${ordersUpdated} ops order${ordersUpdated === 1 ? '' : 's'} synced`,
            diff: JSON.parse(
                JSON.stringify({
                    removedMandatory: removedSummary,
                    priceReduction: {
                        previousFinalMRP: pricingResult.previousFinalMRP,
                        newFinalMRP: pricingResult.newFinalMRP,
                        reduction: pricingResult.reduction,
                        formula: 'uveraaAmount × OPTIONAL_ADDON_MULTIPLIER (same as checkout optional deselect)',
                    },
                    ordersUpdated,
                    stickersRegenerating,
                }),
            ) as Prisma.InputJsonValue,
        },
    });

    return NextResponse.json({
        success: true,
        stack: newStack,
        pricing: updatedPricing,
        removed: removedSummary,
        priceReduction: {
            previousFinalMRP: pricingResult.previousFinalMRP,
            newFinalMRP: pricingResult.newFinalMRP,
            reduction: pricingResult.reduction,
        },
        ordersUpdated,
        stickersRegenerating,
    });
}
