/**
 * Seeds the Part 1 keyword/escalation engine from UVERAA_AUTOMATED_JOURNEY_SPEC_V8.
 * Upserts by `key` — safe to re-run after admin edits (re-running will NOT clobber
 * fields an admin has changed in the dashboard... actually it will, since this is an
 * upsert with a fixed `update` payload. Re-run only when intentionally re-syncing from
 * spec text, not as a routine job).
 *
 * Run with: npx tsx scripts/seed-whatsapp-faq-rules.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type RuleSeed = {
    key: string;
    category: 'ESCALATION' | 'FAQ';
    order: number;
    keywords: string[];
    excludeKeywords?: string[];
    replyText: string;
    escalationPriority?: 'HIGH' | 'NORMAL';
    escalationSlaMinutes?: number;
    noHumanFlag?: boolean;
    phaseMin?: number;
    phaseMax?: number;
    minOccurrenceInWindow?: number;
    occurrenceWindowDays?: number;
    groupKey?: string;
};

// G5 "never escalate" conditions — used both as FAQ 3's keywords and as the exclusion
// list on the FAQ A37 ("is this safe" + medication name) escalation rule.
const NEVER_ESCALATE_CONDITION_KEYWORDS = [
    'thyroid',
    'diabetes',
    'diabetic',
    'prediabetes',
    'metformin',
    'pcos',
    'cholesterol',
    'hypertension',
    'blood pressure',
    'fatty liver',
    'iron deficiency',
    'anemia',
    'anaemia',
];

const rules: RuleSeed[] = [
    // ───────────────────────── 1.1 ESCALATION ─────────────────────────
    {
        key: 'escalation_emergency',
        category: 'ESCALATION',
        order: 1,
        keywords: ['emergency', 'urgent', 'severe', "can't breathe", 'chest pain'],
        replyText:
            "⚠️ If this is a medical emergency, please contact your doctor or emergency services immediately. This can't wait for us.",
        escalationPriority: 'HIGH',
        escalationSlaMinutes: 120,
    },
    {
        key: 'escalation_pregnancy',
        category: 'ESCALATION',
        order: 2,
        keywords: ['pregnant', 'pregnancy', 'breastfeeding', 'nursing'],
        replyText:
            "Thanks for letting us know. 🙂\n\nWe don't currently support pregnant or nursing users — our plans aren't designed for this stage.\n\nPlease speak to your OB-GYN for prenatal nutrition guidance.",
        noHumanFlag: true,
    },
    {
        key: 'escalation_clinical_general',
        category: 'ESCALATION',
        order: 10,
        keywords: [
            'blood thinner',
            'warfarin',
            'clopidogrel',
            'eliquis',
            'xarelto',
            'kidney',
            'ckd',
            'dialysis',
            'creatinine',
            'chemo',
            'chemotherapy',
            'cancer treatment',
            'immunosuppressant',
            "don't know what medication",
            "not sure what i'm on",
            'forgot the name of my medicine',
        ],
        replyText:
            '⚠️ Thanks for letting us know.\n\nThis needs a quick review from our clinical team before we continue.\n\n👨‍⚕️ They\'ll call you within 2 hours.',
        escalationPriority: 'HIGH',
        escalationSlaMinutes: 120,
    },
    {
        key: 'escalation_allergy_rash_phase5',
        category: 'ESCALATION',
        order: 11,
        keywords: ['allergic reaction', 'rash', 'swelling', 'hives', 'itching'],
        phaseMin: 5,
        phaseMax: 5,
        replyText:
            "⚠️ Stop taking your sachets immediately.\n\nTell us exactly what you noticed — our doctor will review within 2 hours. 👨‍⚕️",
        escalationPriority: 'HIGH',
        escalationSlaMinutes: 120,
    },
    {
        key: 'escalation_is_this_safe_medication',
        category: 'ESCALATION',
        order: 12,
        keywords: ['is this safe', 'safe for me', 'safe with'],
        excludeKeywords: NEVER_ESCALATE_CONDITION_KEYWORDS,
        replyText:
            "That's a clinical question specific to your situation. 👨‍⚕️\n\nLet us flag this for our team — they'll review for interactions and get back to you within 2 hours.",
        escalationPriority: 'HIGH',
        escalationSlaMinutes: 120,
    },

    // ───────────────────────── 1.7 phase-dependent (non-escalation half) ─────────────────────────
    {
        key: 'faq_allergy_rash_prepurchase',
        category: 'FAQ',
        order: 50,
        keywords: ['allergic reaction', 'rash', 'swelling', 'hives', 'itching'],
        phaseMax: 4,
        replyText:
            "Good to flag. 🙂\n\nYour questionnaire includes an allergies section — let us know there and our clinical team factors it into your plan.\n\n👉 Start here: https://uveraa.com/start",
    },
    {
        key: 'faq_gi_discomfort_3plus',
        category: 'FAQ',
        order: 51,
        keywords: ['stomach ache', 'nausea', 'bloating', 'gas', 'stomach discomfort', 'upset stomach'],
        phaseMin: 5,
        phaseMax: 5,
        groupKey: 'gi_discomfort',
        minOccurrenceInWindow: 2,
        occurrenceWindowDays: 7,
        replyText: "We've noted this a few times now. 👨‍⚕️\n\nLet our doctor review — they'll call you soon.",
        escalationPriority: 'NORMAL',
        escalationSlaMinutes: 120,
    },
    {
        key: 'faq_gi_discomfort_1_2',
        category: 'FAQ',
        order: 52,
        keywords: ['stomach ache', 'nausea', 'bloating', 'gas', 'stomach discomfort', 'upset stomach'],
        phaseMin: 5,
        phaseMax: 5,
        groupKey: 'gi_discomfort',
        replyText:
            'Common in the first few days — especially with probiotics and iron. 💊\n\nTake with food and plenty of water.\n\nShould settle by Day 3-4. Let us know if it doesn\'t. 💬',
    },
    {
        key: 'faq_9_how_to_take_phase5',
        category: 'FAQ',
        order: 53,
        keywords: ['how to take', 'when to take', 'with food', 'empty stomach', 'missed a dose', 'missed dose', 'forgot to take'],
        phaseMin: 5,
        phaseMax: 5,
        replyText:
            "No worries — just skip that day and continue tomorrow.\n\n⚠️ Don't double up — taking two days' worth at once doesn't help and may cause discomfort.\n\nConsistency over the full 30 days matters more than any single day. 💚",
    },

    // ───────────────────────── 1.2 TOP 10 (checked before the A-library) ─────────────────────────
    {
        key: 'faq_1_price',
        category: 'FAQ',
        order: 100,
        keywords: ['price', 'cost', 'how much', 'expensive', 'fee', 'charges'],
        replyText:
            "💊 Your supplement kit starts from Rs1,500-4,500/month.\n\nThe exact price depends on what your blood work shows you actually need — it's personalised, not one-size-fits-all.\n\n🩸 Blood work is free for founding cohort members.\n\n👉 Start here: https://uveraa.com/start",
    },
    {
        key: 'faq_2_how_it_works',
        category: 'FAQ',
        order: 101,
        keywords: ['how does it work', 'what is uveraa', 'what is this', 'how does this work', 'explain'],
        replyText:
            '🩸 We start with your blood work and a quick lifestyle questionnaire.\n\n👨‍⚕️ Our clinical team identifies exactly what your body needs.\n\n💊 You get a personalised 30-day supplement kit — pre-packed daily sachets, delivered to your door.\n\n👉 Step 1 takes 5 minutes: https://uveraa.com/start',
    },
    {
        key: 'faq_3_managed_conditions',
        category: 'FAQ',
        order: 102,
        keywords: [...NEVER_ESCALATE_CONDITION_KEYWORDS, 'blood pressure'],
        replyText:
            "That's something we work with regularly. 🙂\n\nYour plan factors in your condition and any medication timing, so everything works together properly.\n\n👉 Start your assessment: https://uveraa.com/start",
    },
    {
        key: 'faq_4_blood_test_pain',
        category: 'FAQ',
        order: 103,
        keywords: ['blood test', 'painful', 'needle', 'blood draw', 'scared of blood', 'afraid of needles'],
        replyText:
            "🏠 Quick draw at your home — our lab partner's agent comes to you.\n\nUnder 2 minutes. No clinic, no waiting room.\n\nMost people say it's much less of a deal than they expected.\n\n👉 Last step after the questionnaire: https://uveraa.com/start",
    },
    {
        key: 'faq_5_kit_contents',
        category: 'FAQ',
        order: 104,
        keywords: ['sachet', "what's in the kit", "what comes in the box", 'what do i get', 'package contents'],
        replyText:
            '💊 Your daily supplements come pre-packed in one sachet — morning and evening pouches inside.\n\nNo bottles, no counting. Just open and take.\n\n👉 See exactly what\'s in yours after your assessment: https://uveraa.com/start',
    },
    {
        key: 'faq_6_timeline',
        category: 'FAQ',
        order: 105,
        keywords: ['how long', 'timeline', 'when will i get', 'how many days'],
        replyText:
            '⏱️ Here\'s the timeline:\n\n• Questionnaire: 5 minutes\n• Blood test results: 7-10 hours after collection\n• Personalised plan: within 24 hours of results\n• Kit delivery: 5-9 days after payment\n\n👉 Start here: https://uveraa.com/start',
    },
    {
        key: 'faq_7_vegan',
        category: 'FAQ',
        order: 106,
        keywords: ['vegan', 'vegetarian', 'plant based', 'plant-based'],
        replyText:
            'Great question — we do offer vegan-friendly formulations. 🌱\n\nYour questionnaire includes a dietary preference section, and your plan is built around it.\n\n👉 Start here: https://uveraa.com/start',
    },
    {
        key: 'faq_8_refund_cancel',
        category: 'FAQ',
        order: 107,
        keywords: ['refund', 'cancel', 'lock-in', 'lock in', 'money back', 'guarantee'],
        replyText:
            'No lock-in. ✅\n\n• 30-day satisfaction guarantee — if your biomarkers don\'t improve and you followed the plan, we adjust for free.\n• Cancel any month before your next kit ships.\n\n👉 Start here: https://uveraa.com/start',
    },
    {
        key: 'faq_9_how_to_take_generic',
        category: 'FAQ',
        order: 108,
        keywords: ['how to take', 'when to take', 'with food', 'empty stomach', 'missed a dose', 'missed dose', 'forgot to take'],
        phaseMax: 4,
        replyText:
            "💊 Morning sachet → with breakfast (better absorption with food). Evening sachet → with dinner.\n\n⚠️ If you miss a day, just skip it and continue the next day — don't double up.\n\nYour printed plan has the full protocol once your kit arrives. 📋",
    },
    {
        key: 'faq_10_speak_to_human',
        category: 'FAQ',
        order: 109,
        keywords: ['speak to someone', 'talk to a human', 'call me', 'callback', 'talk to a person', 'real person'],
        replyText:
            "Of course! 👨‍⚕️\n\nWe've noted your request — our team will call you soon.\n\nIn the meantime, if it's something quick, feel free to ask here too.",
        escalationPriority: 'NORMAL',
    },

    // A36 must be checked before FAQ10 (more specific — doctor-specific variant).
    {
        key: 'faq_a36_speak_to_doctor',
        category: 'FAQ',
        order: 99,
        keywords: ['speak to a doctor', 'talk to doctor', 'clinical team call', 'doctor consultation'],
        replyText:
            'Yes — for medical questions, clinical review before activating, or safety concerns. 👨‍⚕️\n\nWe\'ve noted your request. Our clinical team will reach out (usually within 24-48 hours) for a 15-20 min consultation.\n\nThis is free for founding cohort members. 💚',
        escalationPriority: 'NORMAL',
    },

    // ───────────────────────── 1.5 FULL FAQ LIBRARY (A1-A51) ─────────────────────────
    {
        key: 'faq_a1_what_is_uveraa',
        category: 'FAQ',
        order: 200,
        keywords: ['what exactly is uveraa', 'what is uveraa exactly', 'tell me about uveraa', 'what does uveraa do'],
        replyText:
            "🩸 Uveraa is a personalised supplement platform.\n\nWe test your blood, understand your lifestyle, and build a supplement stack that's unique to YOUR body — not generic.\n\n💊 Think of it as precision medicine meets supplements: a real 30-day kit, packed into 1 sachet per day.\n\nNot a diagnosis app. Not a tracker. Actual supplements that work because they're personalised to you.\n\n👉 Start here: https://uveraa.com/start",
    },
    {
        key: 'faq_a2_vs_generic',
        category: 'FAQ',
        order: 201,
        keywords: ['different from gnc', 'different from amazon', 'ishop', 'why not just buy from amazon', 'vs generic'],
        replyText:
            'GNC/Amazon/iShop sell GENERIC supplements — everyone gets the same Vitamin D + B12. 💊\n\nUveraa:\n• 🩸 Tests YOUR blood — your actual levels\n• 📋 Asks about YOUR lifestyle\n• 🎯 Builds YOUR stack — not a template\n• 📊 Measures YOUR results — blood retest at Day 30\n\nGeneric = roughly 30% effective for most people. Personalised = roughly 80%.\n\n👉 See your numbers: https://uveraa.com/start',
    },
    {
        key: 'faq_a3_not_medical_treatment',
        category: 'FAQ',
        order: 202,
        keywords: ['medical treatment', 'diagnosis service', 'are you doctors', 'is this medical advice', 'replace my doctor'],
        replyText:
            "No — we're a SUPPLEMENT PERSONALISATION service. 🙂\n\nWe don't diagnose diseases, don't treat medical conditions, and don't replace your doctor.\n\nWhat we do:\n• 🩸 Test your blood to see micronutrient levels\n• 💊 Recommend supplements based on deficiencies\n• 📊 Track if supplements are working\n\nIf you have a medical condition, that's between you and your doctor — we optimise your supplementation alongside that care.",
    },
    {
        key: 'faq_a4_fssai_approved',
        category: 'FAQ',
        order: 203,
        keywords: ['fssai', 'approved', 'certified', 'gmp', 'quality certification', 'third party tested'],
        replyText:
            'Yes. ✅\n\nAll our supplements are:\n• FSSAI registered\n• GMP certified (Good Manufacturing Practice)\n• Third-party tested for purity + potency\n• No banned substances\n\nEvery batch is tested. We don\'t compromise on quality. 💚',
    },
    {
        key: 'faq_a5_what_supplements',
        category: 'FAQ',
        order: 204,
        keywords: ['what supplements', "what's in my stack", 'what do you carry', 'ingredients list', 'what brands'],
        replyText:
            '💊 We carry 25-26 core supplements — common ones include Vitamin D3, B12 (Methylcobalamin), Magnesium, Iron, Omega-3 (algae-based), Probiotics, Biotin, Zinc, Curcumin, and more.\n\nYour specific stack depends on YOUR blood work — you won\'t know the exact supplements until results are back.\n\n📊 Typical stacks range Rs1,500 (light, 3-4 supplements) to Rs3,500 (comprehensive, 7-8 supplements).\n\n👉 Start here: https://uveraa.com/start',
    },
    {
        key: 'faq_a6_full_process',
        category: 'FAQ',
        order: 205,
        keywords: ['walk me through', 'entire process', 'from start to finish', 'complete process', 'step by step'],
        replyText:
            '⏱️ Here\'s the full journey:\n\n• Day 1: Questionnaire (8-10 min) → instant Body Score\n• Day 2: Blood test (5 min, at home) — Rs1,000 postpaid\n• Day 2-3: Results back (7-10 hrs after blood draw)\n• Day 3-4: Your personalised plan + clinical review\n• Day 4+: You review, ask questions, activate (Rs1,500-4,500)\n• Days 5-7: Kit packed & dispatched\n• Days 7-13: In transit, kit arrives\n• Day 30: Optional blood retest, see before/after\n\n📅 Total: 8-12 days from questionnaire to kit in hand.\n\n👉 Start here: https://uveraa.com/start',
    },
    {
        key: 'faq_a7_can_i_skip_a_step',
        category: 'FAQ',
        order: 206,
        keywords: ['skip a step', 'pause a step', 'can i skip', 'do i have to'],
        replyText:
            "Here's what's flexible and what's not:\n\n⚠️ Can't skip: Questionnaire (we need your health profile) and the kit purchase (that's how we deliver).\n\n✅ Can skip: Blood work (accuracy drops to ~70% from ~95%, but you can still get supplements).\n\n🔄 Can delay: Blood work (do it after the questionnaire) and payment (whenever you're ready).\n\nOur recommendation: do questionnaire + blood work together — faster, more accurate.",
    },
    {
        key: 'faq_a8_questionnaire_without_bloodwork',
        category: 'FAQ',
        order: 207,
        keywords: ['without blood work', 'skip blood test', 'no blood test', 'questionnaire only'],
        replyText:
            "Yes, technically — but here's the trade-off:\n\n📊 Without blood work: ~70% accuracy (we estimate from symptoms + lifestyle).\n\n🩸 With blood work: ~95% accuracy (we know your actual levels) + measurable Day 30 results.\n\nMost people who skip blood work end up wishing they'd done it. Our honest recommendation: do the blood work — it's the difference between guessing and knowing.\n\n👉 https://uveraa.com/start",
    },
    {
        key: 'faq_a9_why_blood_work_needed',
        category: 'FAQ',
        order: 208,
        keywords: ['why do i need blood work', 'just ask questions', 'without testing', 'why blood test necessary'],
        replyText:
            'Fair question. Here\'s the difference: 🩸\n\nThe questionnaire tells us how you FEEL and LIVE.\nBlood work tells us your ACTUAL Vitamin D, B12, inflammation, and lipid levels.\n\nExample: you say "I feel tired." Blood shows D3 is low. We give you the exact dose your body needs — and by Month 1, your D3 level has improved. That\'s proof, not a guess.\n\n👉 https://uveraa.com/start',
    },
    {
        key: 'faq_a10_bloodwork_cost',
        category: 'FAQ',
        order: 209,
        keywords: ['blood work cost', 'who pays for blood test', 'blood test price', 'thyrocare cost'],
        replyText:
            '💳 Blood work costs Rs1,000, paid postpaid to the Thyrocare collection agent when they visit (or at the centre).\n\n🎁 For founding cohort members: this Rs1,000 is fully offset as a discount when you check out for your supplement kit.\n\nSo effectively — blood work is free for founding cohort. ✅\n\nTimeline: collection within 24h of booking, results in 7-10 hours.',
    },
    {
        key: 'faq_a11_data_privacy',
        category: 'FAQ',
        order: 210,
        keywords: ['data safe', 'privacy', 'who sees my data', 'data security', 'blood data access'],
        replyText:
            '🔒 Your blood data is treated as the sensitive information it is.\n\n• Encrypted storage\n• Only our clinical team sees it\n• Never sold to third parties, never shared without permission\n• You can request deletion anytime (within 7 days)\n\nWe use it only to: build your stack, track Day 30 progress, and adjust if needed. That\'s it. 💚',
    },
    {
        key: 'faq_a12_where_blood_drawn',
        category: 'FAQ',
        order: 211,
        keywords: ['where to get blood drawn', 'own lab', 'different lab', 'lab options', 'walk-in center'],
        replyText:
            "🩸 Blood test is done through Thyrocare, our lab partner.\n\nTwo options:\n• 🏠 Home collection — agent comes to you, ~5 min, Rs1,000\n• 🚶 Walk-in Thyrocare centre — no appointment needed, Rs1,000\n\nWe can't use other labs — we need standardised Thyrocare results to interpret consistently. If you have a recent Thyrocare report (within 3 months), you can upload it instead.\n\n👉 https://uveraa.com/start",
    },
    {
        key: 'faq_a13_test_markers',
        category: 'FAQ',
        order: 212,
        keywords: ['what tests', 'blood markers', "what's tested", 'test panel', 'markers included'],
        replyText:
            '🩸 Your blood panel covers 7 categories — 60+ markers total:\n\n• Wellness (HbA1c, hs-CRP, Testosterone, Vitamin B12, Vitamin D)\n• Complete Hemogram (30 markers — full blood count)\n• Iron panel (4 markers)\n• Renal/Kidney function (7 markers)\n• Lipid profile (10 markers — cholesterol, triglycerides)\n• Liver function (12 markers)\n• Electrolytes & Thyroid (6 markers)\n\nThis is one of the most comprehensive panels available for personalisation. Want the full marker list? Just ask. 📋',
    },
    {
        key: 'faq_a14_results_wait_time',
        category: 'FAQ',
        order: 213,
        keywords: ['how long for results', 'results wait time', 'when results', 'blood test results time'],
        replyText:
            '⏱️ Fast:\n\n• Blood drawn: Day 1\n• Results back: 7-10 hours later (often same day)\n• Primary Deficiency Report: ~20 minutes after results arrive\n• Full Supplement Plan: within 5-24 hours\n\nFastest case: blood drawn at 8 AM → results by 3 PM → plan ready by next morning. We move fast because you\'re waiting. 🚀',
    },
    {
        key: 'faq_a15_medication_interactions',
        category: 'FAQ',
        order: 214,
        keywords: ['medication interactions', 'drug interactions', 'on medication', 'taking medicines'],
        replyText:
            'Good question — this is important. 👨‍⚕️\n\nTell us all your medications in the questionnaire. Our clinical team reviews every plan for interactions.\n\n• If ANY concern → we flag it, our team calls you before your kit ships\n• If there\'s a conflict → we don\'t ship, we discuss alternatives\n\nOur rule: we never ship if there\'s a safety concern. You only pay if our clinical team approves the plan. If not — you pay nothing. ✅',
    },
    {
        key: 'faq_a17_allergic_to_something',
        category: 'FAQ',
        order: 216,
        keywords: ['allergic to', 'have an allergy', 'food allergy', 'ingredient allergy'],
        replyText:
            'Good to know — tell us in the questionnaire. 📋\n\nWe check for:\n• Ingredient allergies (gluten, dairy, shellfish, etc.)\n• Cross-contamination risk\n• Inactive ingredients (fillers, binders)\n\nIf we can\'t find a safe alternative for something, we\'ll tell you upfront and remove it from your stack. You only pay if our clinical team approves the final plan. 💚\n\n👉 https://uveraa.com/start',
    },
    {
        key: 'faq_a19_age_groups',
        category: 'FAQ',
        order: 218,
        keywords: ['age group', 'how old', 'age limit', 'minimum age', 'elderly', 'senior citizen'],
        replyText:
            '👤 Adults 18+: Yes, this is who we\'re built for.\n\nBelow 18: Not yet — supplement needs differ for kids/teens. Please consult a paediatrician.\n\n60+: Yes — just mention your age in the questionnaire so we can adjust accordingly. 💚',
    },
    {
        key: 'faq_a20_total_cost',
        category: 'FAQ',
        order: 219,
        keywords: ['total cost', 'exact price', 'exact numbers', 'all costs', 'full pricing'],
        replyText:
            "💳 Here's the full breakdown:\n\nOne-time: Blood test Rs1,000 (offset at checkout for founding cohort — effectively free). Diagnosis/Body Score/Plan: free.\n\nMonthly (supplement kit):\n• Light stack (3-4 supplements): Rs1,500-2,000/month\n• Standard stack (5-6 supplements): Rs2,000-3,000/month\n• Comprehensive stack (7-8 supplements): Rs3,500-4,500/month\n\n🔄 Month 2+: same stack unless your Day 24 reassessment changes it.\n\nOptional retest: +Rs1,000 (recommended around Month 3). Cancel anytime.",
    },
    {
        key: 'faq_a21_payment_schedule',
        category: 'FAQ',
        order: 220,
        keywords: ['when do i pay', 'payment schedule', 'payment timeline', 'when is payment due'],
        replyText:
            "💳 Here's when payment happens:\n\n• Questionnaire: no payment\n• Blood work: Rs1,000 postpaid to Thyrocare (offset at checkout)\n• See your plan: no payment yet\n• Ready to activate: you decide when to pay\n• Payment made → kit ships in ~3 days\n\nReimbursement: the Rs1,000 blood work fee is offset as a discount AT CHECKOUT when you pay for your supplements — not a separate refund afterward.\n\nPayment options: UPI, Credit/Debit card, Net banking.",
    },
    {
        key: 'faq_a22_expensive_vs_multivitamin',
        category: 'FAQ',
        order: 221,
        keywords: ['expensive compared to multivitamin', 'why so expensive', 'cheaper alternative', 'vs multivitamin price'],
        replyText:
            "💊 Look at it this way: a generic multivitamin gives everyone the same formula at random dosages — most people don't know if it's actually working.\n\nUveraa's price reflects what's actually in your kit: clinical-grade forms of multiple supplements (D3, B12, Magnesium, Omega-3, etc.), dosed to YOUR blood levels.\n\n🩸 Buying those same supplements individually — in the right forms, at the right doses — typically costs the same or more than your Uveraa kit. Plus you'd be guessing on dosage.\n\nYou're not paying more for \"supplements\" — you're paying for precision and not having to guess. 🎯",
    },
    {
        key: 'faq_a23_vegetarian',
        category: 'FAQ',
        order: 222,
        keywords: ['vegetarian', 'veg only', 'no meat'],
        replyText:
            "Yes — better than most. 🌱\n\nVegetarians commonly need: B12 (Methylcobalamin), enhanced-absorption Iron (plant-based forms), algae-based Omega-3 (not fish oil).\n\nTell us you're vegetarian in the questionnaire — your blood work shows if you're deficient, and your stack is built with vegetarian-friendly forms throughout.\n\n👉 https://uveraa.com/start",
    },
    {
        key: 'faq_a24_dietary_restrictions',
        category: 'FAQ',
        order: 223,
        keywords: ['gluten free', 'gluten-free', 'dairy free', 'kosher', 'halal', 'lactose'],
        replyText:
            "We can accommodate these. ✅\n\nTell us in the questionnaire: gluten-free, dairy-free, kosher, halal, or any other restriction.\n\nWe'll source supplements that match. If we can't source something to fit your requirement, we'll tell you upfront with alternatives — we don't compromise on your requirements. 🙂\n\n👉 https://uveraa.com/start",
    },
    {
        key: 'faq_a25_how_personalize',
        category: 'FAQ',
        order: 224,
        keywords: ['how do you know my diet', 'without knowing my diet', 'how do you decide', 'how do you personalize'],
        replyText:
            'Great question — we ask. 📋\n\nThe questionnaire covers: diet type, food restrictions, meal timing, digestive issues, and foods you actually want to eat.\n\nCombined with your blood work, we understand both your diet AND your body\'s response to it. That combination is why personalisation works.\n\n👉 https://uveraa.com/start',
    },
    {
        key: 'faq_a26_when_results',
        category: 'FAQ',
        order: 225,
        keywords: ['when will i see results', 'how long to see results', 'when will i feel better', 'results timeline'],
        replyText:
            "⏱️ Depends on what's being optimised:\n\n• Fast (2-3 weeks): Energy/focus, sleep quality\n• Medium (4-8 weeks): Digestion, mood stability\n• Slow (60-90 days): Hair, skin, nails, hormonal balance\n\n📊 Day 1 blood baseline + optional Day 30 retest = measurable proof.\n\nWe don't promise \"you'll feel better\" — we measure \"your blood values improve.\" Biology moves at its own pace; we just track it. 💚",
    },
    {
        key: 'faq_a27_body_score',
        category: 'FAQ',
        order: 226,
        keywords: ['body score', 'what is body score', 'score meaning', '5 domains'],
        replyText:
            '📊 Your Body Score is a snapshot across 5 domains (0-100 each):\n\n• Energy Metabolism\n• Inflammatory Status\n• Micronutrient Absorption\n• Hormonal Balance\n• Gut Health & Recovery\n\n📋 Provisional (after questionnaire): ~70% accurate.\n🩸 Final (after blood work): ~95% accurate.\n\nYou\'ll see both — so you understand the impact of blood work.',
    },
    {
        key: 'faq_a28_measure_working',
        category: 'FAQ',
        order: 227,
        keywords: ['how do you measure', "how do you know it's working", 'proof it works', 'measuring progress'],
        replyText:
            'Three ways: 📊\n\n1. Blood work (most important) — Day 1 baseline vs Day 30 retest. This is proof, not a feeling.\n2. Self-assessment — your own energy/mood ratings over time.\n3. Body metrics — sleep trackers, photos, fitness performance (if you track these already).\n\nBlood work is the truth. Everything else is confirmation. 💚',
    },
    {
        key: 'faq_a29_early_retest',
        category: 'FAQ',
        order: 228,
        keywords: ['retest before day 30', 'early retest', 'test again sooner', 'retest earlier'],
        replyText:
            "You can, but it's not recommended. ⏱️\n\nSupplements take time to build up — too early a retest gives misleading results. Day 30 is the sweet spot.\n\n• Day 30 retest: optional, Rs500\n• Day 60: optional, Rs500\n• Day 90: recommended, Rs500\n\nIf you're impatient — trust your feelings first. You'll likely notice energy/sleep changes by Week 2-3, and blood work confirms it at Day 30. 💚",
    },
    {
        key: 'faq_a30_questionnaire_length',
        category: 'FAQ',
        order: 229,
        keywords: ['why so long', '8-10 minutes', 'why so many questions', 'questionnaire length', 'takes too long'],
        replyText:
            "We could make it 90 seconds — age, goal, sleep quality, done. A lot of brands do exactly that. We don't, because every question has a clinical reason. 📋\n\nYour answers score 7 biological indices that determine exactly what goes in your sachet — energy metabolism, inflammation, absorption patterns, hormonal status, lifestyle, deficiency symptoms, and safety flags.\n\n8 minutes of honesty. That's all we need to get it right. 🎯",
    },
    {
        key: 'faq_a31_dont_know_answer',
        category: 'FAQ',
        order: 230,
        keywords: ["don't know the answer", 'not sure how to answer', 'unsure what to put', "what if i don't know"],
        replyText:
            "Give your best guess. 🙂\n\nThe questionnaire gives us ~70% of the picture, blood work gives the remaining ~30% (the definitive part). Together = full accuracy.\n\nIf your guess is off but blood work is clear, we go with the blood work. If you're genuinely confused by a question — just ask, we'll clarify. No penalty for uncertainty, just honesty. 💚",
    },
    {
        key: 'faq_a32_pause_questionnaire',
        category: 'FAQ',
        order: 231,
        keywords: ['pause questionnaire', 'come back later', 'save progress', 'continue later'],
        replyText:
            'Yes — within 7 days. ✅\n\nStart, complete what you can, pause whenever. When you resume within 7 days, the system remembers where you left off.\n\nAfter 7 days, you\'ll be asked whether to continue or restart.\n\nRecommendation: doing it all at once (8-10 min) reduces decision fatigue — but pausing is completely fine if you need to. 🙂\n\n👉 https://uveraa.com/start',
    },
    {
        key: 'faq_a33_kit_delivery',
        category: 'FAQ',
        order: 232,
        keywords: ['how do i receive', 'comes to my home', 'delivery to home', 'shipping address'],
        replyText:
            "📦 Yes — direct to your home via our delivery partner.\n\n• Discreet, unmarked packaging — no \"health supplements\" labels\n• Shipping: 3 days packing + 2-6 days transit = 5-9 days total\n• You'll get a tracking link with real-time WhatsApp updates\n\nInside: 30 daily sachets, your printed supplement plan, doctor's notes, blood work interpretation, and a WhatsApp support link. 📋",
    },
    {
        key: 'faq_a35_pause_subscription',
        category: 'FAQ',
        order: 234,
        keywords: ['pause subscription', 'pause my plan', 'pause delivery', 'skip a month'],
        replyText:
            'Yes — anytime. ✅\n\nJust tell us "pause from [date] to [date]." No charges during the pause, no penalty, no time limit — 1 month, 3 months, longer, all fine.\n\nTo resume: just tell us "I\'m back." Same stack unless you want changes. No questions asked. 💚',
    },
    {
        key: 'faq_a38_legit_or_scam',
        category: 'FAQ',
        order: 237,
        keywords: ['is this legit', 'is this a scam', 'is uveraa real', 'trust uveraa', 'is this fake'],
        replyText:
            'Fair question — let us earn your trust. 🙂\n\n• Founder: Prateek Siyal (previous exit: PrettyKrafts → Mensa Brands, 2022)\n• Lab partner: Thyrocare — 2M+ tests/year, India\'s largest diagnostic chain, 25+ year history\n• Certifications: FSSAI registered, GMP certified, third-party tested\n• Real clinical oversight — doctors actually review every plan\n\nWe\'re betting our reputation on your Month 3 renewal. Check us out online — we\'d rather you verify than regret. 💚',
    },
    {
        key: 'faq_a39_too_complicated',
        category: 'FAQ',
        order: 238,
        keywords: ['just take a multivitamin', 'too complicated', 'seems complex', 'why not simple'],
        replyText:
            'You can — many people do. 🙂\n\nHere\'s the typical pattern: generic multivitamin → 1 month → "is this working?" → uncertain → either repurchase or give up.\n\nWith Uveraa: we test your blood (know your actual levels) → build YOUR stack → Month 1 blood retest shows whether it\'s working → you renew because you KNOW, not because you hope.\n\nSame time commitment, much clearer outcome. 🎯\n\n👉 https://uveraa.com/start',
    },
    {
        key: 'faq_a40_insurance',
        category: 'FAQ',
        order: 239,
        keywords: ['insurance cover', 'insurance claim', 'covered by insurance', 'reimbursable insurance'],
        replyText:
            "Typically no — insurance covers prescribed medicines for diseases, not preventative supplements. 🙂\n\nThe good news: Uveraa is affordable (Rs1,500-4,500/month), you'll notice results (so it doesn't sit unused), and you can pay monthly.\n\nMost users pay out-of-pocket because the value is clear once they feel the difference. 💚",
    },
    {
        key: 'faq_a41_no_results_by_day30',
        category: 'FAQ',
        order: 240,
        keywords: ["what if it doesn't work", "what if i don't feel anything", 'no results by day 30', "doesn't work for me"],
        replyText:
            "Honest answer: some people don't feel it right away — especially for hair/skin changes, which take longer. 🙂\n\nHere's what we do:\n• Month 1: check blood retest + your feedback\n• Month 2: adjust the stack based on data\n• Month 3: reassess — if it's genuinely not working, we pause, troubleshoot, and refund. No judgment.\n\nWe're betting on your Month 3 renewal — if that doesn't happen, that's feedback we need too. 💚",
    },
    {
        key: 'faq_a42_sachet_look_like',
        category: 'FAQ',
        order: 241,
        keywords: ['what does the sachet look like', 'show me packaging', 'sachet design', 'what does it look like'],
        replyText:
            '📦 Each daily sachet (Day 1 to Day 30) fits in your palm, with clean, minimalist Uveraa branding.\n\nInside: 2-3 inner pouches labelled by timing —\n🌅 Morning pouch (e.g. D3 + K2)\n🌆 Evening pouch (e.g. Omega-3 + Curcumin)\n💤 Bedtime pouch (if applicable)\n\nEverything pre-measured, everything labelled. Rip, take, done. No bottles, no loose pills, no counting. ✅',
    },
    {
        key: 'faq_a43_sachet_timing',
        category: 'FAQ',
        order: 242,
        keywords: ['sachet organized', 'timing slots', 'when to take each pouch', 'pouch timing'],
        replyText:
            '⏱️ Each sachet has pouches by timing slot:\n\n1️⃣ Empty stomach (e.g. Iron)\n2️⃣ With breakfast (e.g. D3, fat-soluble vitamins)\n3️⃣ With lunch (optional, some stacks)\n4️⃣ With dinner (e.g. Omega-3, Magnesium)\n5️⃣ Before bedtime (e.g. Magnesium, L-Theanine)\n6️⃣ Post-workout (optional)\n\nWe handle all the timing science — some supplements interact, some need food. You just follow the pouch labels. 💊',
    },
    {
        key: 'faq_a44_pill_or_powder',
        category: 'FAQ',
        order: 243,
        keywords: ['pill or powder', 'capsule or tablet', 'what form', 'how do i take it', 'swallow or mix'],
        replyText:
            '💊 Most common: capsules (vegetable capsules, vegan-friendly, fast absorption).\n\nSome supplements: powders (mix with water/food).\nRarely: tablets (if capsule form unavailable).\n\nWe choose the most bioavailable clinical-grade form for YOU — e.g. Magnesium Glycinate over Oxide, D3 as Cholecalciferol. All FSSAI certified, all tested. Less than 1 minute per pouch. ✅',
    },
    {
        key: 'faq_a45_missed_dose_travel',
        category: 'FAQ',
        order: 244,
        keywords: ['what if i miss', 'what if i travel', 'what if i forget'],
        phaseMax: 4,
        replyText:
            "No need to worry. 🙂\n\nMissed a dose? Just take the next pouch at its right time — don't double up.\n\nTravelling? Each sachet is self-contained — fits in a pocket or bag. No loose pills, no fragile bottles. Just grab the day's sachet and go, even through airport security. ✈️",
    },
    {
        key: 'faq_a46_why_sachets_not_bottles',
        category: 'FAQ',
        order: 245,
        keywords: ['why one sachet', 'why not bottles', 'why sachets', 'sachet vs bottles'],
        replyText:
            'Multiple bottles = confusion, forgetting, bulky travel. Most people who go this route give up within a month. 📦\n\n1 sachet = everything for that day, pre-measured, labelled. Grab it, take the morning pouch, take the evening pouch, done.\n\nPeople following a daily-sachet system stick with it far more consistently than people juggling multiple bottles. The packaging IS the intervention. ✅',
    },
    {
        key: 'faq_a47_box_contents',
        category: 'FAQ',
        order: 246,
        keywords: ["what's inside the box", "what's in the kit box", 'unboxing', 'what comes with the kit'],
        replyText:
            "📦 Your box includes:\n\n• 30 daily sachets (numbered Day 1-30, sealed individually)\n• Your printed Supplement Plan (what, why, when, expected timeline)\n• Doctor's notes (clinical summary + any special instructions)\n• Blood work interpretation (your baseline values explained)\n• Compliance tracker sheet\n• Printed how-to instructions\n• WhatsApp support card (QR code)\n\nClean, premium presentation — built to feel clinical, not promotional. 💚",
    },
    {
        key: 'faq_a48_easy_to_use',
        category: 'FAQ',
        order: 247,
        keywords: ['easy to use', 'not tech savvy', 'will i understand', 'is it simple', 'too complicated to use'],
        replyText:
            'Designed to be simple. 🙂\n\n• Sachets labelled by date, pouches colour-coded by timing\n• Instructions in plain language with icons — no medical jargon\n• Daily WhatsApp reminders (the app you already use)\n• Printed compliance sheet — just tick a box, no app needed\n\nMorning: grab today\'s sachet, take the labelled pouch with breakfast. Done. Questions? Just reply on WhatsApp — no logins, no portals. ✅',
    },
    {
        key: 'faq_a49_capsule_alternatives',
        category: 'FAQ',
        order: 248,
        keywords: ["can't swallow pills", 'sensitive to capsules', 'alternative to capsules', "can't swallow capsules"],
        replyText:
            "Yes, we have options. 💊\n\nWe default to capsules (best balance of ease + absorption). If capsules don't work for you, tell us in the questionnaire — we'll source powder forms instead (mix with water, juice, or food).\n\nSame cost either way — we handle the sourcing. ✅\n\n👉 https://uveraa.com/start",
    },
    {
        key: 'faq_a50_sample_before_buying',
        category: 'FAQ',
        order: 249,
        keywords: ['sample sachet', 'product demo', 'see before ordering', 'demo before buying', 'show me a sample'],
        replyText:
            "Not in Phase 1 (founding cohort) — we're still refining packaging based on early feedback. 🙂\n\nWhat we can offer instead:\n• Unboxing video from a real founding cohort member\n• Product photos (sachets, pouches, scale references)\n• Optional 15-min video call with our team\n\nYou're betting on us early — that's exactly why blood work is free and replacements are easy. Low risk for you. 💚",
    },
    {
        key: 'faq_a51_storage_space',
        category: 'FAQ',
        order: 250,
        keywords: ['storage space', 'fits in fridge', 'fits in cabinet', 'how big is the box', 'box size'],
        replyText:
            'Not much at all. 📦\n\nBox size: roughly 8" x 6" x 6" — smaller than a shoebox, ~200-300g.\n\nStorage: room temperature (15-25°C), any cabinet or drawer. No fridge needed.\n\nShelf life: 30 days — exactly the duration of your kit. Fits easily in a small bag for travel too. ✅',
    },

    // ───────────────────────── 4.4 (static content, no phase dependency) ─────────────────────────
    {
        key: 'faq_12_reset_advantage',
        category: 'FAQ',
        order: 300,
        keywords: ['reset advantage', '3 month', '3-month', 'discount for longer'],
        replyText:
            "💳 Reset Advantage: pay Rs1,000 extra today → 12% off Month 2 and 3. Redeemed in Month 3.\n\nDeficiency correction needs 90 days. If you're committed, it saves you money. Always optional. 🙂",
    },
    {
        key: 'faq_13_thinking_about_it',
        category: 'FAQ',
        order: 301,
        keywords: ['think about it', 'not ready', 'later', 'maybe later', 'need time'],
        replyText:
            "Completely fine. 🙂\n\nYour plan stays active for 7 days — activate any time in that window.\n\nIf something specific is on your mind, just reply and we'll help. 💬",
    },
];

async function main() {
    for (const rule of rules) {
        await prisma.whatsAppFaqRule.upsert({
            where: { key: rule.key },
            create: rule,
            update: rule,
        });
    }
    console.log(`Seeded ${rules.length} WhatsAppFaqRule rows.`);
}

main()
    .catch((err) => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
