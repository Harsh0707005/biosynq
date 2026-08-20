/** Month 2 Review & Pay opens this many full days after Day 1 is confirmed. */
export const MONTH_2_MIN_DAYS_AFTER_DAY1 = 25;

/**
 * Cycle start = Order.day1ConfirmedAt when present, else User.day1StartDate
 * (both are written when the user confirms Day 1).
 */
export function resolveDay1ConfirmedAt(
    day1ConfirmedAts: ReadonlyArray<Date | string | null | undefined>,
    day1StartDate?: Date | string | null,
): Date | null {
    const fromOrders = day1ConfirmedAts
        .map((d) => (d ? new Date(d).getTime() : Number.NaN))
        .filter((t) => Number.isFinite(t));
    if (fromOrders.length > 0) {
        return new Date(Math.min(...fromOrders));
    }
    if (day1StartDate) {
        const t = new Date(day1StartDate).getTime();
        if (Number.isFinite(t)) return new Date(t);
    }
    return null;
}

export function calendarDaysElapsedSince(start: Date, now: Date = new Date()): number {
    return Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Month 2 checkout is allowed only when the user already has exactly one paid kit
 * and at least 25 days have elapsed since Day 1 confirmation.
 */
export function isMonth2ReviewEligible(input: {
    paidKitCount: number;
    day1ConfirmedAts: ReadonlyArray<Date | string | null | undefined>;
    day1StartDate?: Date | string | null;
    now?: Date;
}): boolean {
    if (input.paidKitCount !== 1) return false;
    const start = resolveDay1ConfirmedAt(input.day1ConfirmedAts, input.day1StartDate);
    if (!start) return false;
    return calendarDaysElapsedSince(start, input.now ?? new Date()) >= MONTH_2_MIN_DAYS_AFTER_DAY1;
}
