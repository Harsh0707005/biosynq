/**
 * Client helper: mark an admin entity as opened and nudge the sidebar to refresh.
 * Fire-and-forget safe — never throws to callers.
 */
import type { AdminOpenableEntity } from '@/lib/admin/markOpened';

export const ADMIN_BADGES_REFRESH_EVENT = 'admin-badges-refresh';

export function requestAdminBadgesRefresh() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(ADMIN_BADGES_REFRESH_EVENT));
}

export async function markAdminItemOpened(
    entity: AdminOpenableEntity,
    id: string,
): Promise<void> {
    if (!id) return;
    try {
        const res = await fetch('/api/admin/badges/mark-opened', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entity, id }),
        });
        if (res.ok) requestAdminBadgesRefresh();
    } catch {
        // ignore — badge poll will eventually catch up
    }
}
