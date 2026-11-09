/**
 * Points Redcliffe's webhooks at us, and shows what is currently registered.
 *
 * Registration is per environment and per key: staging webhooks live against the staging key,
 * production against the production one. Run it once per environment after the endpoint is
 * deployed, and again whenever the URL or the shared secret changes.
 *
 *   npx tsx scripts/redcliffe-webhooks.ts list
 *   npx tsx scripts/redcliffe-webhooks.ts set https://uveraa.com/api/webhooks/redcliffe
 *   npx tsx scripts/redcliffe-webhooks.ts trigger <bookingId> <webhook_type>
 *
 * `set` reads REDCLIFFE_WEBHOOK_SECRET and registers it as an auth header, so our endpoint can
 * tell a real push from anyone who has guessed the URL. Register without one and the URL is
 * the only thing protecting it.
 */

import {
    HOME_COLLECTION_HOOKS,
    listWebhooks,
    setWebhook,
    triggerMockWebhook,
} from '@/lib/redcliffe/webhooks';
import { redcliffeHosts, isRedcliffeConfigured } from '@/lib/redcliffe/client';

async function main() {
    if (!isRedcliffeConfigured()) {
        throw new Error('Set REDCLIFFE_API_HOST and REDCLIFFE_API_KEY first');
    }
    console.log('host:', redcliffeHosts()[0]);

    const [command, ...rest] = process.argv.slice(2);

    if (!command || command === 'list') {
        const hooks = await listWebhooks();
        if (hooks.length === 0) {
            console.log('No webhooks registered.');
            return;
        }
        for (const h of hooks) {
            console.log(
                `  ${h.hookType.padEnd(24)} ${h.url}  active=${h.isActive} auth=${h.hasAuth ? 'yes' : 'NO'}`,
            );
        }
        const unprotected = hooks.filter((h) => !h.hasAuth);
        if (unprotected.length > 0) {
            console.log(`\n${unprotected.length} webhook(s) have no auth header set.`);
        }
        return;
    }

    if (command === 'set') {
        const url = rest[0];
        if (!url || !/^https:\/\//.test(url)) {
            throw new Error('Pass the full https URL of the webhook endpoint');
        }
        const secret = process.env.REDCLIFFE_WEBHOOK_SECRET?.trim();
        const header = process.env.REDCLIFFE_WEBHOOK_HEADER?.trim() || 'authorization';
        if (!secret) {
            console.log('REDCLIFFE_WEBHOOK_SECRET is not set — registering without an auth header.');
        }
        const res = await setWebhook({
            url,
            hookTypes: HOME_COLLECTION_HOOKS,
            ...(secret ? { authKey: header, authValue: secret } : {}),
        });
        console.log('registered:', JSON.stringify(res).slice(0, 400));
        console.log(`\n${HOME_COLLECTION_HOOKS.length} trigger types pointed at ${url}`);
        return;
    }

    if (command === 'trigger') {
        const [bookingId, type] = rest;
        if (!bookingId || !type) throw new Error('Usage: trigger <bookingId> <webhook_type>');
        console.log(await triggerMockWebhook(bookingId, type));
        return;
    }

    throw new Error(`Unknown command: ${command}`);
}

main().catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
});
