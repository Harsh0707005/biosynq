/**
 * Curated, always-on Uveraa knowledge base for the WhatsApp support agent.
 *
 * WHY THIS FILE EXISTS
 * The agent used to be grounded only by `WhatsAppFaqRule` rows whose keywords
 * substring-matched the inbound message. A single typo dropped the entire knowledge
 * base: "what si uveraa?" does not contain "what is uveraa", so the brand rule scored
 * zero overlap, was filtered out of context, and the model invented a product
 * ("women's wellness … cycle tracking … people who menstruate") that does not exist.
 *
 * Everything below is therefore injected on EVERY turn, never keyword-gated.
 *
 * SOURCES — every line traces to one of:
 *   - prod `WhatsAppFaqRule` replyText (43 active rules)
 *   - rulebooks/WHATSAPP_SALES_RULEBOOK/.../UVERAA_UNIFIED_WHATSAPP_RULEBOOK_V4_1.txt (S3)
 * Nothing here may be written from general knowledge. If a fact is not in a source,
 * it does not belong in this file — the agent must hand off instead.
 *
 * This file is the single auditable statement of what the agent believes.
 */

export type KnowledgeEntry = {
    /** Stable id the model must cite when it answers from this entry. */
    key: string;
    topic: string;
    content: string;
};

export const UVERAA_KNOWLEDGE: readonly KnowledgeEntry[] = [
    {
        key: 'brand.what_is_uveraa',
        topic: 'What Uveraa is',
        content: [
            'Uveraa is a personalised supplement platform built on your blood, not guesswork.',
            'We test your blood to see actual levels rather than going by symptoms.',
            'We ask how you live, eat, sleep and move.',
            'We build a supplement stack for your body and send it as one sachet a day in a 30 day kit.',
            'Around day 30 we recheck your blood to see if it is working.',
            'It is not a diagnosis app and not generic vitamins.',
        ].join(' '),
    },
    {
        key: 'brand.who_its_for',
        topic: 'Who Uveraa is for',
        content: [
            'Uveraa is for any adult who wants their supplements based on their own blood work.',
            'It is not restricted by gender and it is not a women only product.',
            'There is no cycle tracking and no menstrual health feature.',
            'Every plan comes from that person\'s own blood results and lifestyle.',
            'If someone asks whether it is only for women, say plainly that it is not.',
        ].join(' '),
    },
    {
        key: 'brand.not_medical',
        topic: 'Not a medical or diagnosis service',
        content: [
            'Uveraa is not a medical treatment or a diagnosis service.',
            'We test blood to see micronutrient levels, suggest supplements for what is low, and track whether they help.',
            'We do not diagnose disease, treat conditions, or replace anyone\'s doctor.',
            'If someone has a condition such as thyroid, diabetes or PCOS, that stays between them and their doctor.',
            'We work on their supplements alongside that care.',
        ].join(' '),
    },
    {
        key: 'brand.company',
        topic: 'Company, founder and credentials',
        content: [
            'Uveraa was founded by Prateek Siyal, who earlier founded PrettyKrafts. That business was acquired by Mensa Brands in 2022.',
            'Our lab partner has over 25 years in diagnostics and runs more than 2 million tests a year, the largest in India.',
            'We are FSSAI registered, GMP certified and third party tested.',
            'A real doctor reviews every plan before it ships.',
        ].join(' '),
    },
    {
        key: 'journey.overview',
        topic: 'The full journey, end to end',
        content: [
            'Day 1 you fill the questionnaire, which takes 8 to 10 minutes, and your Body Score is ready straight away.',
            'Day 2 your blood test is booked with our lab partner and collected at home or at a centre.',
            'Results come back 7 to 10 hours after collection.',
            'Day 3 your plan is built and reviewed by our clinical team.',
            'From day 4 you look over your plan, ask us anything, and activate it when you are ready.',
            'Days 5 to 7 the kit is packed and dispatched, then 2 to 4 days in transit depending on where you are.',
            'Most people have their kit in hand 8 to 12 days after the questionnaire.',
        ].join(' '),
    },
    {
        key: 'journey.questionnaire',
        topic: 'The questionnaire',
        content: [
            'The questionnaire takes 8 to 10 minutes and is filled in on the web, not over chat.',
            'It covers lifestyle, diet, sleep, activity and health background.',
            'Your Body Score is ready as soon as you submit it.',
            'You can save your progress and come back later.',
            'If someone is unsure of an answer, best estimate beats skipping it.',
        ].join(' '),
    },
    {
        key: 'journey.blood_work',
        topic: 'Blood work, why and how',
        content: [
            'Blood work is what makes a plan specific instead of generic. It shows real nutrient levels rather than guessing from symptoms.',
            'Collection happens at home or at a partner centre, arranged through our lab partner.',
            'Results come back 7 to 10 hours after collection.',
            'Anyone who already has a recent blood report can upload that instead of booking with us.',
        ].join(' '),
    },
    {
        key: 'journey.after_results',
        topic: 'What happens after blood results arrive',
        content: [
            'Once results are in we build the plan, then our clinical team reviews it before anything is released.',
            'Until that review is done the person cannot see their plan yet.',
            'When it is released they get their report and plan, and can activate it whenever they want.',
        ].join(' '),
    },
    {
        key: 'journey.delivery',
        topic: 'Dispatch and delivery',
        content: [
            'After you activate, the kit is packed and dispatched in about 3 days.',
            'Transit is another 2 to 4 days depending on location.',
            'Tracking is shared through our courier partner once it goes out.',
        ].join(' '),
    },
    {
        key: 'journey.day1_and_reminders',
        topic: 'Day 1 and daily reminders',
        content: [
            'Day 1 is the day you start taking your supplements. It sets your 30 day cycle.',
            'You set your own Day 1 and can switch daily WhatsApp reminders on or off yourself from your dashboard.',
            'Around day 24 we look at your stack again for the following month.',
        ].join(' '),
    },
    {
        key: 'journey.month2_retest',
        topic: 'Month 2 and retesting',
        content: [
            'We reassess the stack around day 24 for the next month.',
            'Month 2 costs the same unless your stack changes.',
            'A retest at month 3 is optional and costs another 1000 rupees.',
        ].join(' '),
    },
    {
        key: 'pricing.plans',
        topic: 'What it costs',
        content: [
            'The blood test is 1000 rupees, paid once. Your diagnosis, Body Score and clinical review are free.',
            'Monthly kits are Essential at 1500 rupees for 3 to 4 supplements, Standard at 2450 rupees for 5 to 6, and Complete at 3500 rupees for 7 to 8.',
            'What you pay depends on your blood results and what your body actually needs.',
            'Month 2 onwards stays the same price unless your stack changes.',
            'An optional retest at month 3 is another 1000 rupees.',
            'You can cancel any time. There is no lock in.',
        ].join(' '),
    },
    {
        key: 'pricing.value_framing',
        topic: 'Why it costs what it costs',
        content: [
            'The fair comparison is buying the same supplements separately, in clinical grade forms, at the doses your blood actually calls for.',
            'Uveraa puts those into one daily sachet and usually costs the same or less, with the monthly recalibration included.',
            'Never compare Uveraa to a cheap generic multivitamin. It is not the same product.',
        ].join(' '),
    },
    {
        key: 'policy.cancellation_pause',
        topic: 'Cancelling and pausing',
        content: [
            'Before you pay there is no charge and your plan stays valid for 7 days.',
            'Paid but not yet dispatched, you get a full refund and we stop packing.',
            'Already dispatched, we cannot stop it, but a 30 day guarantee applies.',
            'In month 1 there is a 30 day guarantee with a full refund if you are not happy.',
            'A pause holds your next kit until you want it.',
        ].join(' '),
    },
    {
        key: 'product.sachets',
        topic: 'The kit and sachets',
        content: [
            'Your plan arrives as a 30 day kit of daily sachets.',
            'One sachet holds that day\'s supplements, so there are no separate bottles to keep track of.',
        ].join(' '),
    },
    {
        key: 'product.dietary',
        topic: 'Dietary and religious requirements',
        content: [
            'Vegetarian, vegan, Jain, halal, gluten free, dairy free and allergy needs are all captured in the questionnaire.',
            'We take them into account when we build the stack.',
            'For a specific ingredient or allergy question, hand off to the team rather than guessing.',
        ].join(' '),
    },
    {
        key: 'policy.data_privacy',
        topic: 'Data and privacy',
        content: [
            'Blood results and questionnaire answers are used to build and review that person\'s plan.',
            'For anything detailed about how data is stored, shared or kept, hand off to the team rather than improvising.',
        ].join(' '),
    },
    {
        key: 'support.clinical_team',
        topic: 'Talking to the clinical team',
        content: [
            'Anything clinical goes to our clinical team, not to you.',
            'That covers conditions, medicines, interactions, doses, symptoms and reactions.',
            'Offer to put them in touch.',
        ].join(' '),
    },
] as const;

export const KNOWLEDGE_KEYS: ReadonlySet<string> = new Set(UVERAA_KNOWLEDGE.map((e) => e.key));

/** Keys the agent may cite that are not knowledge-base entries. */
export const PERSONAL_CONTEXT_KEY = 'user.account';
/** Their progress (paid, blood work, plan under review or released). Citable for any linked number. */
export const ACCOUNT_STATUS_KEY = 'user.status';
export const FAQ_RULE_KEY_PREFIX = 'faq:';

export function isValidGroundingKey(key: string): boolean {
    if (KNOWLEDGE_KEYS.has(key)) return true;
    if (key === PERSONAL_CONTEXT_KEY || key === ACCOUNT_STATUS_KEY) return true;
    return key.startsWith(FAQ_RULE_KEY_PREFIX);
}

/**
 * Locked communication rules from the WhatsApp rulebook (G4/G5/G7/G10).
 * These are constraints on wording, not facts — they apply to every reply.
 */
export const COMMUNICATION_RULES: readonly string[] = [
    // G4 — partner names must never appear in AI-generated messages.
    'Never name partner companies. Say "our lab partner" (never the lab\'s brand name), "our courier partner", "our manufacturing partner", "our payment partner", and "our doctor" or "our clinical team" (never a doctor\'s name).',
    // G5 — banned language.
    'Never say cure, treat, or reverse a disease. Say "supports", "targets", or "helps address".',
    'Never guarantee an outcome. Say "most users report" or "we expect".',
    'Never state dosage numbers in chat (mg / mcg / IU / CFU). Say "your plan has the right dose for you".',
    'Never call results "bad" or "alarming". Say "below optimal" or "significant deficiency".',
    'Never say "you have <disease>". Say "your <marker> is below the normal range".',
    // G7 — pricing framing.
    'Never compare Uveraa to a cheap generic multivitamin. Compare to buying the same supplements separately in clinical-grade forms at the right doses.',
    // G10 — one question per message.
    'Ask at most one question per message.',
];

/** Rendered once per turn into the system prompt. */
export function renderKnowledgeBase(): string {
    return UVERAA_KNOWLEDGE.map((e) => `[${e.key}] ${e.topic}: ${e.content}`).join('\n\n');
}
