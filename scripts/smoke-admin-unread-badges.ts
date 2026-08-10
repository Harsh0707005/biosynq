/**
 * Smoke-test admin unread badge endpoints.
 *
 * Usage:
 *   ADMIN_SESSION='<cookie value>' npx tsx scripts/smoke-admin-unread-badges.ts
 *   BASE_URL='http://localhost:3000' ADMIN_SESSION='…' npx tsx scripts/smoke-admin-unread-badges.ts
 *
 * Optional: MARK_ENTITY + MARK_ID to exercise mark-opened.
 */
const baseUrl = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const session = process.env.ADMIN_SESSION || '';

if (!session) {
    console.error('Set ADMIN_SESSION to the admin_session cookie value from a logged-in browser.');
    process.exit(1);
}

async function main() {
    const headers = { Cookie: `admin_session=${session}` };

    const countRes = await fetch(`${baseUrl}/api/admin/badges/count`, { headers });
    const countBody = await countRes.json().catch(() => ({}));
    console.log('GET /api/admin/badges/count', countRes.status, countBody);

    if (!countRes.ok) {
        process.exit(1);
    }

    for (const key of ['consultations', 'ipds', 'bloodTests', 'waitlist', 'users', 'ops']) {
        if (typeof countBody[key] !== 'number') {
            console.error(`Missing numeric field: ${key}`);
            process.exit(1);
        }
    }

    const entity = process.env.MARK_ENTITY;
    const id = process.env.MARK_ID;
    if (entity && id) {
        const markRes = await fetch(`${baseUrl}/api/admin/badges/mark-opened`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ entity, id }),
        });
        const markBody = await markRes.json().catch(() => ({}));
        console.log('POST /api/admin/badges/mark-opened', markRes.status, markBody);

        const again = await fetch(`${baseUrl}/api/admin/badges/mark-opened`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ entity, id }),
        });
        const againBody = await again.json().catch(() => ({}));
        console.log('POST mark-opened (idempotent)', again.status, againBody);
        if (!again.ok || againBody.updated !== false) {
            console.warn('Expected second mark-opened to report updated:false (already opened).');
        }
    }

    console.log('Smoke OK');
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
