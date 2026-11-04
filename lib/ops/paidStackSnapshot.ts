import { prisma } from '@/lib/prisma/db';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';
import { stackProtocolDays } from '@/lib/pricing/stackKitQuantity';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { MAX_STACK_DURATION_DAYS } from '@/lib/stack-generation/stackDuration';
import { RELEASED_IPD_STATES, pickLatestReleasedIpd } from '@/lib/ipd/pickLatestReleasedIpd';

export { RELEASED_IPD_STATES };

export interface PaidStackSnapshot {
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
    selectedOptionalSkuCodes: string[];
    /** SKU codes from the IPD core list that remain in this paid stack. Absent on
     *  pre-ops-edit snapshots — treat as “all stored mandatory items”. */
    selectedMandatorySkuCodes: string[];
    kitDays: number;
    savedAt: string;
}

function isStackItem(value: unknown): value is OpsStackItem {
    if (!value || typeof value !== 'object') return false;
    const o = value as Record<string, unknown>;
    return typeof o.skuCode === 'string' || typeof o.name === 'string';
}

export function kitDaysFromStackItems(items: OpsStackItem[]): number {
    if (items.length === 0) return MAX_STACK_DURATION_DAYS;
    const days = items.map((item) => stackProtocolDays(item));
    return Math.min(Math.max(1, ...days), MAX_STACK_DURATION_DAYS);
}

function skuCodesOf(items: OpsStackItem[]): string[] {
    return items.map((i) => String(i.skuCode ?? '')).filter(Boolean);
}

export function buildPaidStackSnapshot(input: {
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
    selectedOptionalSkuCodes: string[];
    selectedMandatorySkuCodes?: string[];
}): PaidStackSnapshot {
    const enriched = enrichStack({
        mandatory: input.mandatory,
        optional: input.optional,
    });
    const mandatory = enriched.mandatory.map((i) => ({ ...i, tier: 'mandatory' as const }));
    const optional = enriched.optional.map((i) => ({ ...i, tier: 'optional' as const }));
    const kitDays = kitDaysFromStackItems([...mandatory, ...optional]);
    return {
        mandatory,
        optional,
        selectedOptionalSkuCodes: input.selectedOptionalSkuCodes,
        selectedMandatorySkuCodes: input.selectedMandatorySkuCodes ?? skuCodesOf(mandatory),
        kitDays,
        savedAt: new Date().toISOString(),
    };
}

/**
 * Same as {@link parsePaidStackSnapshot}, but loads the SKU master first.
 * Use from `after()` hooks / background jobs where the master may not be warm
 * on this worker (payment verify, mark-paid, etc.).
 */
export async function parsePaidStackSnapshotAsync(
    raw: unknown,
): Promise<PaidStackSnapshot | null> {
    const { ensureSkuMasterLoaded } = await import('@/lib/pricing/skuMaster');
    await ensureSkuMasterLoaded();
    return parsePaidStackSnapshot(raw);
}

export function parsePaidStackSnapshot(raw: unknown): PaidStackSnapshot | null {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const storedMandatory = Array.isArray(o.mandatory)
        ? (o.mandatory as unknown[]).filter(isStackItem)
        : [];
    const allOptional = Array.isArray(o.optional)
        ? (o.optional as unknown[]).filter(isStackItem)
        : [];

    // If selected*SkuCodes is explicitly stored, filter to only those codes. If the
    // field is absent (old snapshots), include all stored items for backward compatibility.
    const selectedOptionalSkuCodes = Array.isArray(o.selectedOptionalSkuCodes)
        ? (o.selectedOptionalSkuCodes as string[])
        : null;
    const selectedMandatorySkuCodes = Array.isArray(o.selectedMandatorySkuCodes)
        ? (o.selectedMandatorySkuCodes as string[])
        : null;

    // Legacy snapshots always had at least one mandatory item. Ops can now persist an
    // empty core list; treat that as valid when the field is present or optionals remain.
    if (
        storedMandatory.length === 0 &&
        allOptional.length === 0 &&
        selectedMandatorySkuCodes === null
    ) {
        return null;
    }

    const mandatorySet = selectedMandatorySkuCodes !== null
        ? new Set(selectedMandatorySkuCodes)
        : null;
    const mandatory = mandatorySet !== null
        ? storedMandatory.filter((item) =>
              mandatorySet.has(String((item as Record<string, unknown>).skuCode ?? '')),
          )
        : storedMandatory;

    const selectedSet = selectedOptionalSkuCodes !== null
        ? new Set(selectedOptionalSkuCodes)
        : null;
    const optional = selectedSet !== null
        ? allOptional.filter((item) => selectedSet.has(String((item as Record<string, unknown>).skuCode ?? '')))
        : allOptional;

    const kitDays =
        typeof o.kitDays === 'number' && o.kitDays > 0
            ? Math.min(Math.round(o.kitDays), MAX_STACK_DURATION_DAYS)
            : kitDaysFromStackItems([...mandatory, ...optional]);
    const enriched = enrichStack({ mandatory, optional });
    return {
        mandatory: enriched.mandatory,
        optional: enriched.optional,
        selectedOptionalSkuCodes: selectedOptionalSkuCodes ?? skuCodesOf(enriched.optional),
        selectedMandatorySkuCodes: selectedMandatorySkuCodes ?? skuCodesOf(enriched.mandatory),
        kitDays,
        savedAt: typeof o.savedAt === 'string' ? o.savedAt : new Date().toISOString(),
    };
}

export async function loadPaidStackForOrder(orderId: string): Promise<{
    snapshot: PaidStackSnapshot | null;
    userId: string;
} | null> {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { userId: true, paidStackSnapshot: true },
    });
    if (!order) return null;
    return {
        userId: order.userId,
        snapshot: parsePaidStackSnapshot(order.paidStackSnapshot),
    };
}

/** Display names for the supplements the customer actually paid for (mandatory + selected optional). */
export function paidSupplementNames(snapshot: PaidStackSnapshot | null | undefined): string[] {
    if (!snapshot) return [];
    const names: string[] = [];
    const push = (item: OpsStackItem) => {
        const label = String(item.displayName || item.name || item.skuCode || '').trim();
        if (label && !names.includes(label)) names.push(label);
    };
    for (const item of snapshot.mandatory) push(item);
    for (const item of snapshot.optional) push(item);
    return names;
}

/** Single-line list safe for WhatsApp template parameters (no newlines, capped length). */
export function formatPaidSupplementsForMessage(
    snapshot: PaidStackSnapshot | null | undefined,
    maxLen = 900,
): string {
    const names = paidSupplementNames(snapshot);
    if (names.length === 0) return 'your personalized supplement kit';
    let text = names.join(', ');
    if (text.length > maxLen) {
        text = `${text.slice(0, maxLen - 3).replace(/,\s*[^,]*$/, '')}…`;
    }
    return text.replace(/\s+/g, ' ').trim();
}

/** Build snapshot from latest doctor-approved/released IPD + optional SKU codes (checkout). */
export async function buildPaidStackFromIpd(
    userId: string,
    selectedOptionalSkuCodes: string[],
): Promise<PaidStackSnapshot | null> {
    // This cannot do its job without the SKU master, and getSkuMaster() throws rather than
    // loading it. In a request handler the master is usually already warm, so the throw only
    // showed up in background work — the cron tick and `after()` hooks — where it surfaced as a
    // silently swallowed error rather than anything a caller could see. The loader caches and
    // de-duplicates concurrent calls, so warming it here costs nothing once it is loaded.
    const { ensureSkuMasterLoaded } = await import('@/lib/pricing/skuMaster');
    await ensureSkuMasterLoaded();

    const allIpds = await prisma.iPD.findMany({
        where: { userId, state: { in: RELEASED_IPD_STATES } },
        orderBy: { version: 'desc' },
        take: 10,
        select: { clinicalEvaluation: true, state: true },
    });
    const ipd = pickLatestReleasedIpd(allIpds);
    const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const stack = ce.stack as { mandatory?: unknown[]; optional?: unknown[] } | undefined;
    if (!Array.isArray(stack?.mandatory)) return null;

    const mandatory = (stack.mandatory as unknown[]).filter(isStackItem);
    const allOptional = (Array.isArray(stack.optional) ? stack.optional : []).filter(isStackItem);
    const selectedSet = new Set(selectedOptionalSkuCodes);
    const optional = allOptional.filter((item) =>
        selectedSet.has(String(item.skuCode ?? '')),
    );

    return buildPaidStackSnapshot({
        mandatory,
        optional,
        selectedOptionalSkuCodes: [...selectedOptionalSkuCodes],
    });
}
