import { validateGrounding, validateFollowUp, replyPromisesAction, sanitizeOutgoing } from '@/lib/whatsapp/aiAgent/agentResponder';
import { formatForWhatsApp } from '@/lib/whatsapp/formatMessage';
import { validateQuickReplies } from '@/lib/whatsapp/aiAgent/agentResponder';
import { isGreeting, isKnowTest, KNOW_TEST_BODY } from '@/lib/whatsapp/journey/quickReplies';
import { parseJsonSafely, getAgentTimeoutMs, getAgentReasoningEffort } from '@/lib/whatsapp/aiAgent/provider';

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

// --- Source keys never reach the customer
t('strips a trailing (user.status)', sanitizeOutgoing('Your plan is still under review (user.status).') === 'Your plan is still under review.', sanitizeOutgoing('Your plan is still under review (user.status).'));
t('strips a bracketed knowledge key', sanitizeOutgoing('We test 74 markers [brand.pricing].') === 'We test 74 markers.', sanitizeOutgoing('We test 74 markers [brand.pricing].'));
t('grounding accepts user.status for a linked number', validateGrounding(['user.status'], [], false, true).ok);
t('grounding rejects user.status for an unlinked number', !validateGrounding(['user.status'], [], false, false).ok);
t('a send label passes when a file is on offer', validateQuickReplies(['Send my report'], true).length === 1);
t('a send label is dropped when nothing can be sent', validateQuickReplies(['Send my report'], false).length === 0);

// --- House style: enforced in code, not just asked for in the prompt ----------
const sz = sanitizeOutgoing;
t('em dash becomes a comma', sz('Hi — welcome to Uveraa.') === 'Hi, welcome to Uveraa.', sz('Hi — welcome to Uveraa.'));
t('a dash between numbers is a range, not a comma', sz('Results in 7 – 10 hours.') === 'Results in 7 to 10 hours.', sz('Results in 7 – 10 hours.'));
t('hyphen ranges too', sz('takes 8-10 minutes') === 'takes 8 to 10 minutes', sz('takes 8-10 minutes'));
t('en dash still becomes a comma between words', sz('Blood work – not guesswork.') === 'Blood work, not guesswork.', sz('Blood work – not guesswork.'));
t('semicolon becomes a full stop + capital',
    sz("It's not medical; it optimises supplements.") === "It's not medical. It optimises supplements.",
    sz("It's not medical; it optimises supplements."));
t('hyphenated compound opens up', sz('clinical-grade supplements') === 'clinical grade supplements', sz('clinical-grade supplements'));
t('digit hyphen compound opens up', sz('a 30-day kit') === 'a 30 day kit', sz('a 30-day kit'));
t('order ids keep their hyphens', sz('Order UV-ORD-20260901-00123 shipped.').includes('UV-ORD-20260901-00123'), sz('Order UV-ORD-20260901-00123 shipped.'));
t('iso dates keep their hyphens', sz('Day 1 is 2026-08-31.').includes('2026-08-31'), sz('Day 1 is 2026-08-31.'));
t('only one emoji survives',
    (sz('Blood 🩸 kit 🔄 idea 💡 wave 👋').match(/\p{Extended_Pictographic}/gu) || []).length === 1,
    sz('Blood 🩸 kit 🔄 idea 💡 wave 👋'));
t('a clean message is left alone',
    sz('Your plan costs 2450 rupees a month.') === 'Your plan costs 2450 rupees a month.');
t('no double punctuation left behind', !/,\s*,|\.\s*\./.test(sz('One — two; three — four.')), sz('One — two; three — four.'));

// --- Markdown to WhatsApp: LLM output must never reach a chat as raw Markdown ---
const md = formatForWhatsApp;
t('**bold** becomes *bold*', md('This is **important** stuff') === 'This is *important* stuff', md('This is **important** stuff'));
t('__bold__ becomes *bold*', md('__Heads up__ here') === '*Heads up* here', md('__Heads up__ here'));
t('*italic* becomes _italic_', md('that is *really* good') === 'that is _really_ good', md('that is *really* good'));
t('# heading becomes bold', md('## Your plan\nDetails') === '*Your plan*\nDetails', md('## Your plan\nDetails'));
t('dash bullets become dots', md('- one\n- two') === '• one\n• two', md('- one\n- two'));
t('star bullets become dots', md('* one\n* two') === '• one\n• two', md('* one\n* two'));
t('markdown link becomes label plus url',
    md('See [your dashboard](https://uveraa.com/dashboard) now') === 'See your dashboard: https://uveraa.com/dashboard now',
    md('See [your dashboard](https://uveraa.com/dashboard) now'));
t('inline code loses its backticks', md('run `npm test` now') === 'run npm test now', md('run `npm test` now'));
t('blockquote marker is stripped', md('> quoted line') === 'quoted line', md('> quoted line'));
t('horizontal rule is removed', md('a\n\n---\n\nb') === 'a\n\nb', md('a\n\n---\n\nb'));
t('newlines are preserved', md('line one\nline two') === 'line one\nline two', md('line one\nline two'));
t('plain text is untouched',
    md('Your kit UV-ORD-20260901-00123 is on the way. Day 1 is 2026-08-31.') === 'Your kit UV-ORD-20260901-00123 is on the way. Day 1 is 2026-08-31.',
    md('Your kit UV-ORD-20260901-00123 is on the way. Day 1 is 2026-08-31.'));
t('existing booking summary is untouched',
    md('\u2705 Booking request received!\n\n\ud83d\udccd Address: E8, Indore 452010\n\ud83d\udcc5 Date: 08 September 2026') ===
    '\u2705 Booking request received!\n\n\ud83d\udccd Address: E8, Indore 452010\n\ud83d\udcc5 Date: 08 September 2026');
t('bold inside a bullet survives', md('- **Vitamin D3** helps') === '• *Vitamin D3* helps', md('- **Vitamin D3** helps'));

// --- Quick replies: a button the agent cannot honour is worse than no button ---
const qr = validateQuickReplies;
t('keeps topic labels', JSON.stringify(qr(['Pricing', 'Blood test', 'How it works'])) === JSON.stringify(['Pricing', 'Blood test', 'How it works']));
t('drops a button offering an action', !qr(['Pricing', 'Set my Day 1']).includes('Set my Day 1'), JSON.stringify(qr(['Pricing', 'Set my Day 1'])));
t('drops "Book my test"', !qr(['Book my test']).includes('Book my test'));
t('drops "Send my report"', !qr(['Send my report']).includes('Send my report'));
t('caps at three buttons', qr(['One', 'Two', 'Three', 'Four']).length === 3);
t('drops labels over 20 chars', qr(['This label is far too long to fit']).length === 0);
t('drops duplicates', qr(['Pricing', 'pricing']).length === 1);
t('quick reply labels are style cleaned', qr(['Blood-test']).includes('Blood test'), JSON.stringify(qr(['Blood-test'])));

// --- Greeting and Know Test routing ---
for (const g of ['Hi', 'hi', 'Hello', 'hey!', 'Hii', 'namaste', 'Good morning', 'Start'])
    t(`"${g}" is a greeting`, isGreeting(g));
for (const notG of ['Hi, can you check my order', 'How does this work', 'Know Test', 'hello world how are you'])
    t(`"${notG}" is not a bare greeting`, !isGreeting(notG));
t('"Know Test" routes to the panel list', isKnowTest('Know Test') && isKnowTest('know test') && isKnowTest('  KnowTest '));
t('panel counts sum to 74', (() => {
    const nums = [...KNOW_TEST_BODY.matchAll(/\((\d+)\)/g)].map((m) => Number(m[1]));
    return nums.length === 8 && nums.reduce((a, b) => a + b, 0) === 74;
})(), KNOW_TEST_BODY.match(/covers[^:]*/)?.[0]);

// --- Decision parsing: a recoverable reply must not be thrown away ---------------
type D = { canAnswer?: boolean; reply?: string };
const pj = (v: string) => parseJsonSafely<D>(v);
t('parses clean JSON', pj('{"canAnswer":true,"reply":"hi"}')?.reply === 'hi');
t('recovers a raw newline inside a string (the observed failure)',
    pj('{"canAnswer":true,"reply":"Got it.\nI can\'t set Day 1 from here."}')?.reply?.includes('Day 1') === true);
t('recovers a raw tab inside a string',
    pj('{"canAnswer":true,"reply":"a\tb"}')?.reply === 'a\tb');
t('recovers JSON wrapped in prose',
    pj('Here you go:\n{"canAnswer":true,"reply":"ok"}\nThanks')?.reply === 'ok');
t('recovers JSON in a markdown fence',
    pj('```json\n{"canAnswer":true,"reply":"ok"}\n```')?.reply === 'ok');
t('keeps already-escaped newlines intact',
    pj('{"canAnswer":true,"reply":"line1\\nline2"}')?.reply === 'line1\nline2');
t('still returns null for genuine garbage', pj('not json at all') === null);

// --- Timeout headroom: the reported hang was a 15s ceiling on a ~16s reply -------
t('timeout leaves real headroom', getAgentTimeoutMs() >= 30_000, `${getAgentTimeoutMs()}ms`);
t('reasoning effort is capped for latency',
    ['minimal', 'low'].includes(getAgentReasoningEffort() ?? ''), String(getAgentReasoningEffort()));

console.log(fail === 0 ? '\nALL GUARD TESTS PASS' : `\n${fail} GUARD TESTS FAILED`);
process.exit(fail === 0 ? 0 : 1);
