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
            'Uveraa is a personalised supplement platform — built on your blood, not guesswork.',
            'How it works: we test your blood (actual levels, not symptoms); we ask about your',
            'lifestyle (how you live, eat, sleep, move); we build a supplement stack unique to your',
            'body; we deliver it as one sachet per day in a 30-day kit; and we recheck your blood',
            'around Day 30 as proof it is working.',
            'It is not a diagnosis app and not generic vitamins.',
        ].join(' '),
    },
    {
        key: 'brand.who_its_for',
        topic: 'Who Uveraa is for',
        content: [
            'Uveraa is for adults who want their supplementation based on their own blood work.',
            'It is NOT restricted by gender and is NOT a women-only or women-specific product.',
            'There is no cycle tracking and no menstrual-health feature. Every plan is personalised',
            'from that individual\'s blood results and lifestyle, whoever they are.',
            'If asked whether it is only for women, say plainly that it is not.',
        ].join(' '),
    },
    {
        key: 'brand.not_medical',
        topic: 'Not a medical or diagnosis service',
        content: [
            'Uveraa is NOT a medical treatment or diagnosis service. It is a supplement',
            'personalisation platform: it tests blood to see micronutrient levels, recommends',
            'supplements based on deficiencies, and tracks whether they are working.',
            'It does not diagnose diseases, does not treat medical conditions, and does not replace',
            'a doctor. If someone has a medical condition (thyroid, diabetes, PCOS and so on) that',
            'stays between them and their doctor; Uveraa optimises supplementation alongside that care.',
        ].join(' '),
    },
    {
        key: 'brand.company',
        topic: 'Company, founder and credentials',
        content: [
            'Founder: Prateek Siyal, who previously founded PrettyKrafts (acquired by Mensa Brands in 2022).',
            'The lab partner has 25+ years in diagnostics and runs 2M+ tests a year — India\'s largest.',
            'Certifications: FSSAI registered, GMP certified, third-party tested.',
            'Clinical oversight: a real doctor reviews every plan before it ships.',
        ].join(' '),
    },
    {
        key: 'journey.overview',
        topic: 'The full journey, end to end',
        content: [
            'Day 1: questionnaire (8–10 minutes) — Body Score generated instantly.',
            'Day 2: blood test booked with our lab partner, drawn at home or at a centre.',
            'Day 2: results back 7–10 hours after collection.',
            'Day 3: personalised supplement plan created and clinically reviewed.',
            'Day 4 onwards: you review your plan, ask questions, and activate it with payment.',
            'Days 5–7: kit packed and dispatched (about 3 days).',
            'Days 7–11: in transit (2–4 days depending on location).',
            'Day 8–13: kit arrives at your door.',
            'Total: roughly 8–12 days from questionnaire to kit in hand.',
        ].join(' '),
    },
    {
        key: 'journey.questionnaire',
        topic: 'The questionnaire',
        content: [
            'The questionnaire takes about 8–10 minutes and is filled in on the web, not over chat.',
            'It covers lifestyle, diet, sleep, activity and health background, and produces a Body Score',
            'immediately on submission. Progress can be saved and resumed later.',
            'If someone is unsure of an answer they should give their best estimate rather than skip.',
        ].join(' '),
    },
    {
        key: 'journey.blood_work',
        topic: 'Blood work — why and how',
        content: [
            'Blood work is what makes the plan specific rather than generic: it shows actual',
            'micronutrient levels instead of inferring from symptoms.',
            'Collection is at home or at a partner centre, arranged through our lab partner.',
            'Results come back 7–10 hours after collection.',
            'A user may also upload their own recent blood report instead of booking through us.',
        ].join(' '),
    },
    {
        key: 'journey.after_results',
        topic: 'What happens after blood results arrive',
        content: [
            'Once results are in, a personalised plan is built and then reviewed by the clinical team',
            'before anything is released. Until that review is finished the user does not see the plan.',
            'When it is released the user gets access to their report and plan, and can then choose to',
            'activate it with payment.',
        ].join(' '),
    },
    {
        key: 'journey.delivery',
        topic: 'Dispatch and delivery',
        content: [
            'After activation the kit is packed and dispatched in about 3 days, then spends 2–4 days',
            'in transit depending on location — typically arriving 8–13 days after the questionnaire.',
            'Tracking is shared once the kit is dispatched through our courier partner.',
        ].join(' '),
    },
    {
        key: 'journey.day1_and_reminders',
        topic: 'Day 1 and daily reminders',
        content: [
            'Day 1 is the day the user starts taking their supplements; it anchors their 30-day cycle.',
            'Users set their own Day 1 and can turn daily WhatsApp reminders on or off themselves.',
            'Around Day 24 the stack is reassessed for the next month.',
        ].join(' '),
    },
    {
        key: 'journey.month2_retest',
        topic: 'Month 2 and retesting',
        content: [
            'The stack is reassessed around Day 24 for the following month. Month 2 costs the same',
            'unless the stack changes. An optional retest at Month 3 costs an additional ₹1,000.',
        ].join(' '),
    },
    {
        key: 'pricing.plans',
        topic: 'What it costs',
        content: [
            'One-time: blood test ₹1,000. Diagnosis, Body Score and clinical review are free.',
            'Monthly supplement kit: Essential (3–4 supplements) ₹1,500/month; Standard (5–6',
            'supplements) ₹2,450/month; Complete (7–8 supplements) ₹3,500/month.',
            'The exact price depends on the person\'s blood results and what their body actually needs.',
            'Month 2 onwards is the same price unless the stack changes. Optional Month 3 retest: +₹1,000.',
            'Cancel anytime, no lock-in.',
        ].join(' '),
    },
    {
        key: 'pricing.value_framing',
        topic: 'Why it costs what it costs',
        content: [
            'The honest comparison is against buying the same individual supplements separately, in',
            'clinical-grade forms, at the doses the person\'s blood levels actually call for.',
            'Uveraa consolidates those into one daily sachet and typically costs the same or less,',
            'with precision and monthly recalibration included.',
            'Never compare Uveraa to a cheap generic multivitamin — that is not the same product.',
        ].join(' '),
    },
    {
        key: 'policy.cancellation_pause',
        topic: 'Cancelling and pausing',
        content: [
            'Before payment: no charge, and the plan stays valid for 7 days.',
            'Paid but not yet dispatched: full refund, and packing is halted.',
            'Paid and already dispatched: it cannot be stopped, but a 30-day guarantee applies.',
            'Month 1: 30-day guarantee — full refund if not satisfied. A pause holds the next kit',
            'until the user resumes.',
        ].join(' '),
    },
    {
        key: 'product.sachets',
        topic: 'The kit and sachets',
        content: [
            'The plan arrives as a 30-day kit of daily sachets — one sachet per day containing that',
            'day\'s supplements, rather than a set of separate bottles to manage.',
        ].join(' '),
    },
    {
        key: 'product.dietary',
        topic: 'Dietary and religious requirements',
        content: [
            'Dietary needs — vegetarian, vegan, Jain, halal, gluten-free, dairy-free and allergies —',
            'are captured in the questionnaire and taken into account when the stack is built.',
            'For a specific ingredient or allergy question, hand off to the team rather than guessing.',
        ].join(' '),
    },
    {
        key: 'policy.data_privacy',
        topic: 'Data and privacy',
        content: [
            'Blood results and questionnaire answers are used to build and review that user\'s plan.',
            'For any detailed data-handling, sharing or retention question, hand off to the team',
            'rather than improvising a policy answer.',
        ].join(' '),
    },
    {
        key: 'support.clinical_team',
        topic: 'Talking to the clinical team',
        content: [
            'Anything clinical — a condition, a medication, an interaction, a dose, a symptom or a',
            'reaction — goes to the clinical team, not to this assistant. Offer to connect them.',
        ].join(' '),
    },
] as const;

export const KNOWLEDGE_KEYS: ReadonlySet<string> = new Set(UVERAA_KNOWLEDGE.map((e) => e.key));

/** Keys the agent may cite that are not knowledge-base entries. */
export const PERSONAL_CONTEXT_KEY = 'user.account';
export const FAQ_RULE_KEY_PREFIX = 'faq:';

export function isValidGroundingKey(key: string): boolean {
    if (KNOWLEDGE_KEYS.has(key)) return true;
    if (key === PERSONAL_CONTEXT_KEY) return true;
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
