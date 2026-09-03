import { validateGrounding, validateFollowUp, replyPromisesAction, sanitizeOutgoing } from '@/lib/whatsapp/aiAgent/agentResponder';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra && !ok ? ` — ${extra}` : ''}`);
};

const FAQ = ['faq:rule_abc'];

// --- Grounding: an uncitable answer is an ungrounded answer -------------------
t('real knowledge key accepted', validateGrounding(['brand.what_is_uveraa'], FAQ, false).ok);
t('FAQ key in context accepted', validateGrounding(FAQ, FAQ, false).ok);
t('invented key rejected', !validateGrounding(['brand.made_up_thing'], FAQ, false).ok);
t('mixed real+invented rejected', !validateGrounding(['brand.what_is_uveraa', 'nope'], FAQ, false).ok);
t('no keys at all rejected', !validateGrounding([], FAQ, false).ok);
t('user.account rejected when no personal data', !validateGrounding(['user.account'], FAQ, false).ok);
t('user.account accepted when released', validateGrounding(['user.account'], FAQ, true).ok);
t('FAQ key NOT in this turn rejected', !validateGrounding(['faq:rule_other'], FAQ, false).ok);

// --- Follow-ups: the reminders dead-end, and its variants ---------------------
const strips = (text: string, type: 'clarify' | 'explain' = 'clarify') =>
    validateFollowUp({ type, text }, true).followUp === null;

t('strips "enable daily reminders?" (the original bug)', strips('Would you like me to enable daily reminders?'));
t('strips "shall I pass this to the team to update your Day 1?"', strips('Shall I pass this to the team to update your Day 1 to 2026-09-02?'));
t('strips "want me to book your blood test?"', strips('Want me to book your blood test for tomorrow?'));
t('strips "shall I send your report?"', strips('Shall I send your report across?'));
t('strips "do you want me to cancel that order?"', strips('Do you want me to cancel that order?'));
t('strips "let me set your Day 1"', strips('Let me set your Day 1 to yesterday.'));
t('strips "shall I flag this for the team?"', strips('Shall I flag this for the team?'));
t('keeps a plain clarifying question',
    validateFollowUp({ type: 'clarify', text: 'Which date did you start taking them?' }, true).followUp !== null);
t('keeps a grounded explain offer',
    validateFollowUp({ type: 'explain', text: 'Want me to walk you through the journey?', knowledgeKey: 'journey.overview' }, true).followUp !== null);
t('strips explain offer citing a fake key',
    validateFollowUp({ type: 'explain', text: 'Want me to explain?', knowledgeKey: 'not.a.key' }, true).followUp === null);
t('strips explain offer with no key at all',
    validateFollowUp({ type: 'explain', text: 'Want me to explain?' }, true).followUp === null);

// --- Reply body: second line of defence ---------------------------------------
t('flags a reply body promising an action', replyPromisesAction("Sure — shall I enable your reminders now?"));
t('does not flag an ordinary reply',
    !replyPromisesAction("Your Day 1 is set to 31 Aug. You can change it on your dashboard."));
t('does not flag a refusal that mentions the verbs',
    !replyPromisesAction("I can't enable reminders from here — you can turn them on from your dashboard."));

// --- House style: enforced in code, not just asked for in the prompt ----------
const sz = sanitizeOutgoing;
t('em dash becomes a comma', sz('Hi — welcome to Uveraa.') === 'Hi, welcome to Uveraa.', sz('Hi — welcome to Uveraa.'));
t('en dash becomes a comma', sz('Results in 7 – 10 hours.') === 'Results in 7, 10 hours.', sz('Results in 7 – 10 hours.'));
t('semicolon becomes a full stop + capital',
    sz("It's not medical; it optimises supplements.") === "It's not medical. It optimises supplements.",
    sz("It's not medical; it optimises supplements."));
t('hyphenated compound opens up', sz('clinical-grade supplements') === 'clinical grade supplements', sz('clinical-grade supplements'));
t('digit hyphen compound opens up', sz('a 30-day kit') === 'a 30 day kit', sz('a 30-day kit'));
t('order ids keep their hyphens', sz('Order UV-ORD-20260901-00123 shipped.').includes('UV-ORD-20260901-00123'), sz('Order UV-ORD-20260901-00123 shipped.'));
t('only one emoji survives',
    (sz('Blood 🩸 kit 🔄 idea 💡 wave 👋').match(/\p{Extended_Pictographic}/gu) || []).length === 1,
    sz('Blood 🩸 kit 🔄 idea 💡 wave 👋'));
t('a clean message is left alone',
    sz('Your plan costs 2450 rupees a month.') === 'Your plan costs 2450 rupees a month.');
t('no double punctuation left behind', !/,\s*,|\.\s*\./.test(sz('One — two; three — four.')), sz('One — two; three — four.'));

console.log(fail === 0 ? '\nALL GUARD TESTS PASS' : `\n${fail} GUARD TESTS FAILED`);
process.exit(fail === 0 ? 0 : 1);
