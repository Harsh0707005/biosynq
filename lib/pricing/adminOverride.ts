/**
 * Admin pricing overrides — single resolution point for the user-facing price.
 *
 * The admin IPD page can edit the pricing table (total final, step-1/month
 * totals, line items, rulebook vars) without regenerating the IPD. Those edits
 * are saved into `ipd.pricing._adminOverride` (see PATCH /api/admin/ipd/[id]).
 * Every user-facing price reader (dashboard review screen, checkout price
 * preview, create-order, mark-paid) must resolve the effective final MRP
 * through this helper so admin edits reflect instantly — no regeneration or
 * re-approval required.
 *
 * Precedence: admin override finalMRP > stored finalMRP > stored price.
 */
export function getEffectiveFinalMrp(
    pricing: Record<string, unknown> | null | undefined,
): number | null {
    if (!pricing || typeof pricing !== 'object') return null;

    const override = pricing._adminOverride;
    if (override && typeof override === 'object' && !Array.isArray(override)) {
        const ov = override as Record<string, unknown>;
        if (ov.finalMRP !== null && ov.finalMRP !== undefined && ov.finalMRP !== '') {
            const n = Number(ov.finalMRP);
            if (Number.isFinite(n) && n > 0) return n;
        }
    }

    if (pricing.finalMRP !== null && pricing.finalMRP !== undefined && pricing.finalMRP !== '') {
        const n = Number(pricing.finalMRP);
        if (Number.isFinite(n) && n > 0) return n;
    }

    if (pricing.price !== null && pricing.price !== undefined && pricing.price !== '') {
        const n = Number(pricing.price);
        if (Number.isFinite(n) && n > 0) return n;
    }

    return null;
}
