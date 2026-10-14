/**
 * Tells the team on WhatsApp the moment an AI provider reports the account is out of credits.
 *
 * Plans, IPDs, the support agent and report reading all stop working when OpenAI or Anthropic credits
 * run out, and nothing else surfaces it (a user just sees a plan that never arrives). Rather than edit
 * every call site, `installAiCreditWatcher` wraps `fetch` once per process and looks only at failed
 * responses from the two providers' API hosts, so normal traffic is untouched.
 *
 * One message per provider every few hours, however many calls fail, tracked in the database so both
 * server processes share it.
 *
 * Meta template: `ai_credits_exhausted` (language: en, category: utility)
 *
 *   Uveraa alert: {{1}} API credits have run out.
 *
 *   Plan generation and AI replies will keep failing until the balance is topped up.
 *   Add credits here: {{2}}
 */
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { lastAutomationEventAt, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { logAppError } from '@/lib/logging/appErrorLog';

export const AI_CREDITS_TEMPLATE = 'ai_credits_exhausted';

const DEFAULT_RECIPIENTS = ['+917721856852', '+919753444464', '+919714881000'];
const REALERT_AFTER_MS = 6 * 60 * 60 * 1000;

type Provider = 'openai' | 'anthropic';

const PROVIDERS: Record<Provider, { label: string; host: string; billing: string; exhausted: RegExp }> = {
    openai: {
        label: 'OpenAI',
        host: 'api.openai.com',
        billing: 'https://platform.openai.com/settings/organization/billing',
        exhausted: /insufficient_quota|credit_balance_exhausted|no credits remaining|exceeded your current quota/i,
    },
    anthropic: {
        label: 'Anthropic',
        host: 'api.anthropic.com',
        billing: 'https://console.anthropic.com/settings/billing',
        exhausted: /credit balance is too low|insufficient credit|credit_balance/i,
    },
};

const recipients = (): string[] => {
    const fromEnv = process.env.AI_CREDIT_ALERT_PHONES?.split(',').map((p) => p.trim()).filter(Boolean);
    return fromEnv?.length ? fromEnv : DEFAULT_RECIPIENTS;
};

const inFlight = new Set<Provider>();

export async function alertAiCreditsExhausted(provider: Provider): Promise<void> {
    // A burst of failing calls in one process starts one alert, not one each.
    if (inFlight.has(provider)) return;
    inFlight.add(provider);
    try {
        const info = PROVIDERS[provider];
        const phones = recipients();
        const eventKey = `ai_credits_exhausted:${provider}`;

        // The first recipient's conversation holds the "already told them" record for everyone.
        const lead = await getOrCreateConversationByPhone(phones[0]!);
        const last = await lastAutomationEventAt(lead.id, eventKey);
        if (last && Date.now() - last.getTime() < REALERT_AFTER_MS) return;
        // Recorded first, so a burst of failing calls sends one alert and not one per call.
        await recordAutomationEvent(lead.id, eventKey);

        for (const phone of phones) {
            const { waPhoneNumber } = await getOrCreateConversationByPhone(phone);
            await sendWhatsAppTemplateMessage(waPhoneNumber, {
                templateName: AI_CREDITS_TEMPLATE,
                bypassAutomationPause: true,
                components: [{ type: 'body', parameters: [{ type: 'text', text: info.label }, { type: 'text', text: info.billing }] }],
            });
        }
    } catch (err) {
        logAppError('ops.ai_credit_alert', err, { provider });
    } finally {
        inFlight.delete(provider);
    }
}

const globalForWatcher = globalThis as typeof globalThis & { __aiCreditWatcherInstalled?: boolean };

export function installAiCreditWatcher(): void {
    if (globalForWatcher.__aiCreditWatcherInstalled || typeof globalThis.fetch !== 'function') return;
    globalForWatcher.__aiCreditWatcherInstalled = true;
    const original = globalThis.fetch.bind(globalThis);

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await original(input, init);
        if (response.ok || ![400, 402, 429].includes(response.status)) return response;
        try {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            const provider = (Object.keys(PROVIDERS) as Provider[]).find((p) => url.includes(PROVIDERS[p].host));
            if (!provider) return response;
            // A clone, so the caller still reads the body it expects.
            const body = (await response.clone().text()).slice(0, 2000);
            if (PROVIDERS[provider].exhausted.test(body)) void alertAiCreditsExhausted(provider);
        } catch {
            /* watching must never break the call being watched */
        }
        return response;
    }) as typeof fetch;
}
