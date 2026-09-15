/**
 * DEV_SAFE_MODE: with it on, nothing may reach real customers or shared production systems.
 * With it off, nothing may change. fetch is stubbed to throw, so a guard that lets a call
 * through fails the test instead of quietly hitting a real API.
 */
import { isDevAllowedEmail, isDevAllowedPhone, isDevSafeMode } from '@/lib/env/devSafeMode';
import { getRazorpayCredentials, getRazorpayMode } from '@/lib/payment/razorpayEnv';
import { deleteFromS3 } from '@/lib/storage/s3';
import { sendRapidShypRequest, createRapidShypPickupLocation, errorMessageFromResponse as rsError } from '@/lib/shipping/rapidshyp';
import { sendNimbusPostShipmentRequest, errorMessageFromResponse as npError } from '@/lib/shipping/nimbuspost';
import { createWhatsAppTemplate, updateWhatsAppTemplate } from '@/lib/whatsapp/templates';
import { sendWhatsAppLoginOtp } from '@/lib/whatsapp/sendLoginOtp';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

let networkCalls: string[] = [];
globalThis.fetch = (async (input: unknown) => {
    networkCalls.push(String(input));
    throw new Error(`network call attempted: ${String(input)}`);
}) as typeof fetch;

const withEnv = async (env: Record<string, string | undefined>, fn: () => Promise<void>) => {
    const saved: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(env)) {
        saved[k] = process.env[k];
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    try {
        await fn();
    } finally {
        for (const [k, v] of Object.entries(saved)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
};

(async () => {
    // ---------------- Off: nothing changes ----------------
    await withEnv({ DEV_SAFE_MODE: undefined, RAZORPAY_MODE: 'live', RAZORPAY_LIVE_KEY_ID: 'lk', RAZORPAY_LIVE_KEY_SECRET: 'ls' }, async () => {
        t('off: safe mode reports off', !isDevSafeMode());
        t('off: any phone is allowed', isDevAllowedPhone('+911234567890'));
        t('off: any email is allowed', isDevAllowedEmail('someone@example.com'));
        t('off: live Razorpay mode is respected', getRazorpayMode() === 'live');
        t('off: live credentials are returned', getRazorpayCredentials()?.mode === 'live');
    });

    // ---------------- On ----------------
    await withEnv(
        {
            DEV_SAFE_MODE: 'true',
            DEV_ALLOWED_PHONES: undefined,
            DEV_ALLOWED_EMAILS: 'team@uveraa.com',
            RAZORPAY_MODE: 'live',
            RAZORPAY_LIVE_KEY_ID: 'live_key',
            RAZORPAY_LIVE_KEY_SECRET: 'live_secret',
            RAZORPAY_TEST_KEY_ID: 'test_key',
            RAZORPAY_TEST_KEY_SECRET: 'test_secret',
            RAPIDSHYP_API_KEY: 'x',
        },
        async () => {
            t('on: safe mode reports on', isDevSafeMode());

            // Phones: team numbers in any format; everyone else refused.
            for (const p of ['+919714881000', '919714881000', '9714881000', '+91 97148 81000', '+917828029856'])
                t(`on: team number "${p}" allowed`, isDevAllowedPhone(p));
            for (const p of ['+919876543210', '', null, '97148810'])
                t(`on: "${String(p)}" refused`, !isDevAllowedPhone(p as string));

            // Emails: only the configured list.
            t('on: allowlisted email allowed (case-insensitive)', isDevAllowedEmail('Team@Uveraa.com'));
            t('on: customer email refused', !isDevAllowedEmail('customer@gmail.com'));
            await withEnv({ DEV_ALLOWED_EMAILS: undefined }, async () => {
                t('on: with no email allowlist, every address is refused', !isDevAllowedEmail('team@uveraa.com'));
            });

            // Razorpay: never live, even with RAZORPAY_MODE=live copied from prod.
            t('on: Razorpay forced to test mode', getRazorpayMode() === 'test');
            const creds = getRazorpayCredentials();
            t('on: test credentials used, never live', creds?.mode === 'test' && creds.keyId === 'test_key', JSON.stringify(creds));

            networkCalls = [];

            // S3: delete is a no-op.
            let s3Threw = false;
            try {
                await deleteFromS3('blood-reports/prod-user/prod-report/file.pdf');
            } catch {
                s3Threw = true;
            }
            t('on: S3 delete does nothing and does not throw', !s3Threw);

            // Couriers: refused with a readable reason, no network.
            const rs = await sendRapidShypRequest({} as Parameters<typeof sendRapidShypRequest>[0]);
            t('on: RapidShyp booking refused', rs.success === false && /dev environment/i.test(rsError(rs)), rsError(rs));
            const loc = await createRapidShypPickupLocation({} as Parameters<typeof createRapidShypPickupLocation>[0]);
            t('on: RapidShyp pickup location refused', loc.success === false);
            const np = await sendNimbusPostShipmentRequest({} as Parameters<typeof sendNimbusPostShipmentRequest>[0]);
            t('on: NimbusPost booking refused', np.success === false && /dev environment/i.test(npError(np)), npError(np));

            // WhatsApp templates on the shared business account: refused.
            const created = await createWhatsAppTemplate({ name: 'x' } as Parameters<typeof createWhatsAppTemplate>[0]);
            t('on: template create refused', created.success === false);
            const updated = await updateWhatsAppTemplate('hsm', {} as Parameters<typeof updateWhatsAppTemplate>[1]);
            t('on: template update refused', updated.success === false);

            // Login OTP to a customer's number: refused up front with a clear message.
            const otp = await sendWhatsAppLoginOtp('+919876543210');
            t('on: login OTP to a non-team number refused with a clear message',
                otp.ok === false && otp.status === 403 && /dev site/i.test(otp.error), JSON.stringify(otp));

            t('on: none of the above made a network call', networkCalls.length === 0, networkCalls.join(', '));
        },
    );

    console.log(fail === 0 ? '\nALL DEV SAFE MODE TESTS PASS' : `\n${fail} FAILED`);
    process.exit(fail === 0 ? 0 : 1);
})();
