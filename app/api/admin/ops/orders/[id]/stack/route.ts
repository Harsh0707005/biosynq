import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import {
    buildPaidStackSnapshot,
    parsePaidStackSnapshot,
    RELEASED_IPD_STATES,
} from '@/lib/ops/paidStackSnapshot';
import { parseOrderStickerAssets, setStickerAsset } from '@/lib/ops/stickerAssets';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';

function isStackItem(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object') return false;
    const o = value as Record<string, unknown>;
    return typeof o.skuCode === 'string' || typeof o.name === 'string';
}

/** Full mandatory + optional pool from the user's latest released IPD (the doctor-approved
 *  plan) — this is the catalog ops is allowed to include or remove items from, regardless of
 *  what the customer actually selected/paid for at checkout. */
async function loadIpdStackPool(userId: string): Promise<{
    mandatory: OpsStackItem[];
    allOptional: OpsStackItem[];
} | null> {
    const allIpds = await prisma.iPD.findMany({
        where: { userId, state: { in: RELEASED_IPD_STATES } },
        orderBy: { version: 'desc' },
        take: 10,
        select: { clinicalEvaluation: true, state: true },
    });
    const ipd = allIpds.find((i) => i.state === 'ADMIN_APPROVED') || allIpds[0] || null;
    const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const stack = ce.stack as { mandatory?: unknown[]; optional?: unknown[] } | undefined;
    if (!Array.isArray(stack?.mandatory)) return null;

    return {
        mandatory: (stack.mandatory as unknown[]).filter(isStackItem) as OpsStackItem[],
        allOptional: (Array.isArray(stack.optional) ? stack.optional : []).filter(isStackItem) as OpsStackItem[],
    };
}

type StackItemWithSubText = OpsStackItem & { subText?: string | null };

function withSubText(
    items: OpsStackItem[],
    skuMaster: Record<string, { subText?: string | null }>,
): StackItemWithSubText[] {
    return items.map((item) => ({
        ...item,
        subText: skuMaster[String(item.skuCode ?? '')]?.subText ?? null,
    }));
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({
        where: { id },
        select: { userId: true, paidStackSnapshot: true },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const pool = await loadIpdStackPool(order.userId);
    if (!pool) {
        return NextResponse.json({ error: 'No approved IPD stack found for this user' }, { status: 400 });
    }

    await ensureSkuMasterLoaded();
    const skuMaster = getSkuMaster();
    const enriched = enrichStack({ mandatory: pool.mandatory, optional: pool.allOptional });

    const paid = parsePaidStackSnapshot(order.paidStackSnapshot);
    const allMandatoryCodes = enriched.mandatory
        .map((item) => String(item.skuCode ?? ''))
        .filter(Boolean);

    return NextResponse.json({
        mandatory: withSubText(enriched.mandatory, skuMaster),
        allOptional: withSubText(enriched.optional, skuMaster),
        selectedOptionalSkuCodes: paid?.selectedOptionalSkuCodes ?? [],
        selectedMandatorySkuCodes: paid?.selectedMandatorySkuCodes ?? allMandatoryCodes,
    });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const rawCodes = body?.selectedOptionalSkuCodes;
    const selectedOptionalSkuCodes: string[] | null = Array.isArray(rawCodes)
        ? rawCodes.map((c: unknown) => String(c))
        : null;
    if (!selectedOptionalSkuCodes) {
        return NextResponse.json({ error: 'selectedOptionalSkuCodes must be an array' }, { status: 400 });
    }

    // Optional for backwards compatibility: omit = keep every IPD core item.
    const rawMandatory = body?.selectedMandatorySkuCodes;
    const selectedMandatorySkuCodes: string[] | null = Array.isArray(rawMandatory)
        ? rawMandatory.map((c: unknown) => String(c))
        : null;

    const order = await prisma.order.findUnique({
        where: { id },
        select: { userId: true, opsNotes: true, stickerAssets: true, paidStackSnapshot: true },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const pool = await loadIpdStackPool(order.userId);
    if (!pool) {
        return NextResponse.json({ error: 'No approved IPD stack found for this user' }, { status: 400 });
    }

    const validOptionalCodes = new Set(pool.allOptional.map((item) => String(item.skuCode ?? '')));
    const unknownOptional = selectedOptionalSkuCodes.filter((code) => !validOptionalCodes.has(code));
    if (unknownOptional.length > 0) {
        return NextResponse.json(
            { error: `Unknown optional SKU code(s): ${unknownOptional.join(', ')}` },
            { status: 400 },
        );
    }

    const validMandatoryCodes = new Set(pool.mandatory.map((item) => String(item.skuCode ?? '')));
    if (selectedMandatorySkuCodes) {
        const unknownMandatory = selectedMandatorySkuCodes.filter((code) => !validMandatoryCodes.has(code));
        if (unknownMandatory.length > 0) {
            return NextResponse.json(
                { error: `Unknown mandatory SKU code(s): ${unknownMandatory.join(', ')}` },
                { status: 400 },
            );
        }
    }

    await ensureSkuMasterLoaded();
    const skuMaster = getSkuMaster();

    const selectedOptionalSet = new Set(selectedOptionalSkuCodes);
    const optional = pool.allOptional.filter((item) => selectedOptionalSet.has(String(item.skuCode ?? '')));

    const resolvedMandatoryCodes = selectedMandatorySkuCodes
        ?? pool.mandatory.map((item) => String(item.skuCode ?? '')).filter(Boolean);
    const selectedMandatorySet = new Set(resolvedMandatoryCodes);
    const mandatory = pool.mandatory.filter((item) => selectedMandatorySet.has(String(item.skuCode ?? '')));

    const snapshot = buildPaidStackSnapshot({
        mandatory,
        optional,
        selectedOptionalSkuCodes,
        selectedMandatorySkuCodes: resolvedMandatoryCodes,
    });

    // Sachet stickers are pre-rendered once and cached in S3 (see stickerGenerationWorker) —
    // invalidate the cached asset so ops is prompted to regenerate against the new stack
    // instead of shipping a sticker sheet for the old add-on selection. Every other warehouse
    // document (pick sheet, packing sheet, outer-box/delivery stickers, supplement summary)
    // is rendered fresh per request from paidStackSnapshot, so those pick up the change
    // automatically with no extra step.
    const assets = parseOrderStickerAssets(order.stickerAssets);
    const nextAssets = setStickerAsset(assets, 'combined', {
        status: 'idle',
        error: null,
        s3Key: null,
    });

    const itemLabel = (item: OpsStackItem) => String(item.name ?? item.skuCode ?? '').trim() || 'unknown';
    const labelsFor = (items: OpsStackItem[]) =>
        items.length > 0 ? items.map(itemLabel).join(', ') : 'none';

    const prev = parsePaidStackSnapshot(order.paidStackSnapshot);
    const prevMandatoryCodes = new Set(
        prev?.selectedMandatorySkuCodes
            ?? prev?.mandatory.map((item) => String(item.skuCode ?? '')).filter(Boolean)
            ?? pool.mandatory.map((item) => String(item.skuCode ?? '')).filter(Boolean),
    );
    const prevOptionalCodes = new Set(prev?.selectedOptionalSkuCodes ?? []);
    const removedCore = pool.mandatory.filter((item) => {
        const code = String(item.skuCode ?? '');
        return prevMandatoryCodes.has(code) && !selectedMandatorySet.has(code);
    });
    const includedCore = mandatory;
    const removedAddons = pool.allOptional.filter((item) => {
        const code = String(item.skuCode ?? '');
        return prevOptionalCodes.has(code) && !selectedOptionalSet.has(code);
    });
    const includedAddons = optional;

    const noteParts = [
        `included core: ${labelsFor(includedCore)}`,
        ...(removedCore.length > 0 ? [`removed core: ${labelsFor(removedCore)}`] : []),
        `included add-ons: ${labelsFor(includedAddons)}`,
        ...(removedAddons.length > 0 ? [`removed add-ons: ${labelsFor(removedAddons)}`] : []),
    ];
    const noteLine = `[${new Date().toISOString()}] Ops adjusted stack — ${noteParts.join('; ')}`;
    const opsNotes = order.opsNotes ? `${order.opsNotes}\n${noteLine}` : noteLine;

    const updated = await prisma.order.update({
        where: { id },
        data: {
            paidStackSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            stickerAssets: nextAssets as unknown as Prisma.InputJsonValue,
            opsNotes,
        },
    });

    return NextResponse.json({
        success: true,
        ipdStack: {
            mandatory: withSubText(snapshot.mandatory, skuMaster),
            optional: withSubText(snapshot.optional, skuMaster),
            kitDays: snapshot.kitDays,
            fromPaidSnapshot: true,
            optionalUnconfirmed: false,
        },
        stickerAssets: parseOrderStickerAssets(updated.stickerAssets),
        opsNotes: updated.opsNotes,
    });
}
