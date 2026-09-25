/**
 * Who the WhatsApp agent answers.
 *
 * Getting this wrong is visible to customers in both directions: too narrow and people are met
 * with silence, too wide and the agent talks to numbers someone meant to exclude. The pilot
 * list is gone, so the default has to be "everyone", and the env var has to still work as the
 * lever that takes it back to a pilot without a deploy.
 */
import { isAiAgentAllowedPhone, isAiAgentEnabled } from '@/lib/whatsapp/aiAgent/provider';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const withEnv = (env: Record<string, string | undefined>, fn: () => void) => {
    const saved: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(env)) {
        saved[k] = process.env[k];
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    try {
        fn();
    } finally {
        for (const [k, v] of Object.entries(saved)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
};

const CUSTOMER = '+919876543210';
const TEAM = '+919714881000';

(async () => {
    // ---- default: no list, everybody gets an answer ----
    withEnv({ AI_AGENT_ALLOWED_PHONES: undefined, AI_AGENT_ENABLED: undefined }, () => {
        t('a customer is answered', isAiAgentAllowedPhone(CUSTOMER));
        t('a team number is still answered', isAiAgentAllowedPhone(TEAM));
        t('an unformatted number is answered', isAiAgentAllowedPhone('9876543210'));
        t('a number with spaces is answered', isAiAgentAllowedPhone('+91 98765 43210'));
        t('a number from outside India is answered', isAiAgentAllowedPhone('+14155550123'));
        t('the agent is on by default', isAiAgentEnabled());
    });

    // An empty or whitespace variable is the same as not setting one.
    withEnv({ AI_AGENT_ALLOWED_PHONES: '' }, () => {
        t('an empty list means everyone', isAiAgentAllowedPhone(CUSTOMER));
    });
    withEnv({ AI_AGENT_ALLOWED_PHONES: '   ' }, () => {
        t('a blank list means everyone', isAiAgentAllowedPhone(CUSTOMER));
    });

    // ---- the lever back to a pilot ----
    withEnv({ AI_AGENT_ALLOWED_PHONES: '+919714881000,+917828029856' }, () => {
        t('a listed number is answered', isAiAgentAllowedPhone(TEAM));
        t('a listed number matches without the country code', isAiAgentAllowedPhone('9714881000'));
        t('a listed number matches with spacing', isAiAgentAllowedPhone('+91 97148 81000'));
        t('an unlisted customer is not answered', !isAiAgentAllowedPhone(CUSTOMER));
        t('an empty phone is not answered', !isAiAgentAllowedPhone(''));
    });

    // ---- the kill switch ----
    withEnv({ AI_AGENT_ENABLED: 'false' }, () => {
        t('the agent can be switched off', !isAiAgentEnabled());
    });
    withEnv({ AI_AGENT_ENABLED: 'true' }, () => {
        t('and switched back on', isAiAgentEnabled());
    });

    console.log(fail === 0 ? '\nALL AGENT AUDIENCE TESTS PASS' : `\n${fail} FAILED`);
    process.exit(fail === 0 ? 0 : 1);
})();
