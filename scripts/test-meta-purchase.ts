/**
 * Meta Purchase reporting: one event per paid order, keyed by the order id, with Meta's hashing rules.
 * Needs the local database. Run: npx tsx scripts/test-meta-purchase.ts
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma/db';
import { reportPurchaseToMeta } from '@/lib/analytics/metaCapi';
import { cleanMetaCookie } from '@/lib/analytics/fbCookies';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function main() {
    process.env.META_CAPI_ACCESS_TOKEN = 'test-token';
    const calls: Array<{ url: string; body: any }> = [];
    let respond: () => Response = () => new Response('{"events_received":1}', { status: 200 });
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return respond();
    }) as typeof fetch;

    await prisma.user.deleteMany({ where: { phoneNumber: '9999000016' } });
    const user = await prisma.user.create({
        data: { phoneNumber: '9999000016', name: 'Asha Verma', email: ' Asha@Example.COM ', addressCity: 'New Delhi', addressState: 'Madhya Pradesh', addressPincode: '110 001' },
    });
    try {
        const order = await prisma.order.create({
            data: { userId: user.id, amount: 2000, status: 'NEW', paymentGateway: 'razorpay', orderId: 'order_meta_t1', uvOrderId: 'UV-T-1', fbp: 'fb.1.1700000000000.123456', fbc: 'fb.1.1700000000000.AbCdEf' },
        });

        // Two simultaneous confirmations: exactly one report.
        const results = await Promise.all([reportPurchaseToMeta(order.id), reportPurchaseToMeta(order.id)]);
        assert.deepEqual([...results].sort(), ['already_sent', 'sent']);
        assert.equal(calls.length, 1, 'one request to Meta');
        const ev = calls[0]!.body.data[0];
        assert.equal(ev.event_name, 'Purchase');
        assert.equal(ev.event_id, order.id, 'event_id is the order id (the dedup key)');
        assert.equal(ev.custom_data.value, 2000);
        assert.equal(ev.custom_data.currency, 'INR');
        assert.equal(ev.custom_data.order_id, order.id, 'order_id matches event_id');
        assert.deepEqual(ev.user_data.em, [sha('asha@example.com')]);
        assert.deepEqual(ev.user_data.ph, [sha('919999000016')]);
        assert.deepEqual(ev.user_data.fn, [sha('asha')]);
        assert.deepEqual(ev.user_data.ln, [sha('verma')]);
        assert.deepEqual(ev.user_data.ct, [sha('newdelhi')], 'spaces stripped');
        assert.deepEqual(ev.user_data.st, [sha('madhyapradesh')], 'spaces stripped');
        assert.deepEqual(ev.user_data.zp, [sha('110001')]);
        assert.equal(ev.user_data.fbp, 'fb.1.1700000000000.123456', 'fbp raw');
        assert.equal(ev.user_data.fbc, 'fb.1.1700000000000.AbCdEf', 'fbc raw');
        assert.ok(calls[0]!.url.includes('/events?access_token='));

        // A later retry (Razorpay webhook, replay) sends nothing.
        assert.equal(await reportPurchaseToMeta(order.id), 'already_sent');
        assert.equal(calls.length, 1);

        // A free order is a sale of 0, not a missing one.
        const free = await prisma.order.create({ data: { userId: user.id, amount: 0, status: 'NEW', paymentGateway: 'promo_free', orderId: 'order_meta_t2' } });
        assert.equal(await reportPurchaseToMeta(free.id), 'sent');
        assert.equal(calls[1]!.body.data[0].custom_data.value, 0);
        assert.equal(calls[1]!.body.data[0].user_data.fbp, undefined, 'missing cookies are omitted, never sent empty');

        // Meta rejecting it releases the claim so a retry can try again.
        const retry = await prisma.order.create({ data: { userId: user.id, amount: 2000, status: 'NEW', paymentGateway: 'razorpay', orderId: 'order_meta_t3' } });
        respond = () => new Response('{"error":{"message":"bad"}}', { status: 400 });
        assert.equal(await reportPurchaseToMeta(retry.id), 'failed');
        respond = () => new Response('{"events_received":1}', { status: 200 });
        assert.equal(await reportPurchaseToMeta(retry.id), 'sent');

        assert.equal(cleanMetaCookie('fb.1.1700000000000.abc'), 'fb.1.1700000000000.abc');
        assert.equal(cleanMetaCookie('<script>'), null);
        console.log('meta purchase: all checks passed');
    } finally {
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
    }
}
main().catch((e) => { console.error(e); process.exit(1); });
