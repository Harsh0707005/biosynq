/**
 * Which sachet timing slots a user actually has supplements in.
 *
 * Reminders used to be sent for every slot in REMINDER_SLOTS to every eligible user, so
 * someone whose kit contains nothing to take on an empty stomach still got the 08:00
 * "empty stomach" nudge. A reminder to take something you were never prescribed is worse
 * than no reminder, so a slot is only ever reminded when their paid kit has an item in it.
 *
 * The slots are derived through the same path that prints their sachet stickers
 * (parsePaidStackSnapshot -> stackItemsToPickLines -> inferTimingSlot), so what they are
 * reminded about matches what is physically in the sachet.
 */

import { prisma } from '@/lib/prisma/db';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { stackItemsToPickLines, type TimingSlotId } from '@/lib/ops/skuOpsMeta';
import {
    parsePaidStackSnapshot,
    buildPaidStackFromIpd,
    type PaidStackSnapshot,
} from '@/lib/ops/paidStackSnapshot';
import { paidDeliveredKitOrderWhere } from '@/lib/whatsapp/medicineReminders/eligibility';
import {
    ADHERENCE_MEDICINES,
    type AdherenceMedicineKey,
} from '@/lib/whatsapp/medicineReminders/constants';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:medicineReminders:slots:${tag}]`, JSON.stringify(data ?? {}));

/** WITH_LUNCH is a retired slot that ops folds into After Breakfast. */
function canonicalSlot(slot: TimingSlotId): TimingSlotId {
    return slot === 'WITH_LUNCH' ? 'WITH_BREAKFAST' : slot;
}

export function slotsFromSnapshot(snapshot: PaidStackSnapshot): Set<TimingSlotId> {
    const lines = stackItemsToPickLines(snapshot.mandatory, snapshot.optional);
    const slots = new Set<TimingSlotId>();
    for (const line of lines) slots.add(canonicalSlot(line.timingSlot));
    return slots;
}

/**
 * Slots this user's delivered kit covers.
 *
 * Returns null when the stack cannot be determined at all. Callers must treat null as
 * "send nothing": guessing here is what produced the wrong reminder in the first place.
 */
export async function activeReminderSlotsForUser(
    userId: string
): Promise<Set<TimingSlotId> | null> {
    // Newest delivered kit wins — a month-2 order can change the stack.
    const order = await prisma.order.findFirst({
        where: { userId, ...paidDeliveredKitOrderWhere },
        orderBy: { createdAt: 'desc' },
        select: { id: true, paidStackSnapshot: true },
    });
    if (!order) {
        log('no_delivered_order', { userId });
        return null;
    }

    await ensureSkuMasterLoaded();

    let snapshot = parsePaidStackSnapshot(order.paidStackSnapshot);

    // Orders placed before snapshots were stored fall back to the released IPD stack.
    if (!snapshot) {
        snapshot = await buildPaidStackFromIpd(userId, []);
        if (snapshot) log('snapshot_from_ipd_fallback', { userId, orderId: order.id });
    }

    if (!snapshot) {
        log('no_stack_found', { userId, orderId: order.id });
        return null;
    }

    const slots = slotsFromSnapshot(snapshot);
    if (slots.size === 0) {
        log('stack_resolved_to_no_slots', { userId, orderId: order.id });
        return null;
    }

    return slots;
}

/**
 * Resolve the user's paid stack once. Exported so callers that need both the slots and the
 * adherence medicines do not hit the database twice.
 */
export async function paidStackForReminders(userId: string): Promise<PaidStackSnapshot | null> {
    const order = await prisma.order.findFirst({
        where: { userId, ...paidDeliveredKitOrderWhere },
        orderBy: { createdAt: 'desc' },
        select: { id: true, paidStackSnapshot: true },
    });
    if (!order) return null;

    await ensureSkuMasterLoaded();

    const snapshot =
        parsePaidStackSnapshot(order.paidStackSnapshot) ?? (await buildPaidStackFromIpd(userId, []));
    return snapshot;
}

/**
 * Which of the fixed Template 3 medicines this user actually takes.
 *
 * Template 3's buttons are static in Meta and cannot be personalised, but what we record as
 * "scheduled" must not be. Recording all six for everyone wrote SupplementLog rows marking
 * supplements the user was never prescribed as taken.
 *
 * Returns null when the stack cannot be resolved, so callers can decline to guess.
 */
export async function adherenceMedicineKeysForUser(
    userId: string
): Promise<AdherenceMedicineKey[] | null> {
    const snapshot = await paidStackForReminders(userId);
    if (!snapshot) return null;

    const items = [...snapshot.mandatory, ...snapshot.optional];
    if (items.length === 0) return null;

    const codes = new Set(
        items.map((i) => String(i.skuCode ?? '').trim().toUpperCase()).filter(Boolean)
    );
    const names = items
        .map((i) => String(i.displayName || i.name || '').toLowerCase())
        .filter(Boolean);

    const keys = ADHERENCE_MEDICINES.filter((med) => {
        if (codes.has(med.skuCode.toUpperCase())) return true;
        const needle = med.displayName.toLowerCase();
        return names.some((n) => n.includes(needle));
    }).map((med) => med.medicineKey);

    return keys.length > 0 ? keys : null;
}
