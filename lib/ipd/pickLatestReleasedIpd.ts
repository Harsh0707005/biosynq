/**
 * Pick the newest IPD that is released to the user (purchasable / active cycle).
 *
 * Prefer highest version among all released states — do NOT prefer ADMIN_APPROVED
 * over a newer ACTIVE_CYCLE. Admin pricing overrides often land on the latest IPD
 * the admin has open; if that version auto-advanced to ACTIVE_CYCLE while an older
 * ADMIN_APPROVED remains, preferring ADMIN_APPROVED would serve stale pricing.
 */
export const RELEASED_IPD_STATES: string[] = [
    'ADMIN_APPROVED',
    'ACTIVE_CYCLE',
    'REVIEW_WINDOW',
    'PAUSED',
    'TERMINATED',
];

export type ReleasedIpdState = (typeof RELEASED_IPD_STATES)[number];

export function isReleasedIpdState(state: string | null | undefined): state is ReleasedIpdState {
    return !!state && RELEASED_IPD_STATES.includes(state);
}

/** `ipds` must already be ordered by version desc (newest first). */
export function pickLatestReleasedIpd<T extends { state: string }>(ipds: readonly T[]): T | null {
    return ipds.find((ipd) => isReleasedIpdState(ipd.state)) ?? null;
}
