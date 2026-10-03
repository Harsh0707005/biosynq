export const PLAN_ASSETS = {
    boxOpen: '/plan-assets/box-open.png',
    boxLifestyle: '/plan-assets/box-lifestyle.jpg',
    morning: '/plan-assets/lifestyle-morning.jpg',
    teamDoctor: '/plan-assets/team-doctor.jpg',
    teamPharmacologist: '/plan-assets/team-pharmacologist.jpg',
    teamNutritionist: '/plan-assets/team-nutritionist.jpg',
    product1: '/plan-assets/uveraa-product-1.webp',
    product2: '/plan-assets/uveraa-product-2.webp',
    product3: '/plan-assets/uveraa-product-3.webp',
    product4: '/plan-assets/uveraa-product-4.webp',
    thyrocareLogo: '/plan-assets/thyrocare-logo.png',
    founderVideo: '/plan-assets/founder-video.mp4',
    founderPoster: '/plan-assets/founder-poster.jpg',
} as const;

/** The five-step explainer film that replaced the written step cards. */
export const HOW_VIDEO = {
    /** Posters match the two crops: 1080x1350 portrait below 768px, 1920x1080 above it. */
    poster: '/plan-assets/Uveraa-five-step-mobile-poster.png',
    desktopPoster: '/plan-assets/Uveraa-five-step-desktop-poster.png',
    desktopWebm: '/plan-assets/Uveraa-five-step-desktop.webm',
    desktopMp4: '/plan-assets/Uveraa-five-step-desktop.mp4',
    mobileWebm: '/plan-assets/Uveraa-five-step-mobile.webm',
    mobileMp4: '/plan-assets/Uveraa-five-step-mobile.mp4',
    label:
        'How Uveraa works in five steps, from your assessment and blood work to clinical review and personalized kit dispatch',
} as const;

export const TIMING_SLOTS = [
    'Empty Stomach',
    'After Breakfast',
    'During Workout',
    'After Workout',
    'After Dinner',
    'Before Bedtime',
] as const;

export const INCLUDED = [
    'Personalized daily sachets',
    'Your deficiency report',
    'Monthly refinement',
    'WhatsApp support',
    'Doctors & nutritionist support',
] as const;

/** Said on the report itself, where people decide whether any of this is trustworthy. */
export const REPORT_USPS = [
    {
        title: 'No guesswork',
        body: 'Your data is analysed by our clinical team for a science backed output.',
    },
    {
        title: 'Private and encrypted',
        body: 'All your data is confidential, encrypted, and used only to build your package.',
    },
] as const;

/** The small print behind each number on the report, opened from the info buttons. */
export const REPORT_TOOLTIPS = {
    score: {
        label: 'How is my score calculated?',
        title: 'How your score is calculated',
        body: 'is a provisional read from your questionnaire answers across 6 domains — energy, sleep, stress, gut, skin & hair, and hormonal. It weighs how many deficiency signals appeared and how strong each one is. It is a starting signal, not a diagnosis — blood work confirms the real numbers and a doctor sets your final doses.',
    },
    deficiencySignals: {
        label: 'What is a deficiency signal?',
        body: 'A pattern in your answers that commonly tracks with a low nutrient marker. Blood work confirms it before any dose is set.',
    },
    highPriority: {
        label: 'What counts as high priority?',
        body: 'Signals your doctor looks at first because they affect energy, sleep or medication safety.',
    },
} as const;

/**
 * The actives most questionnaires point to. Shown as "probable" on purpose: the real set is
 * only settled once blood work is read, so no dose appears next to any of them here.
 */
export const PROBABLE_SUPPLEMENTS = [
    { name: 'Vitamin D', body: 'Low sun exposure and afternoon fatigue are often linked to this.' },
    { name: 'Magnesium', body: 'Night waking and muscle tightness are often linked to this.' },
    { name: 'Omega-3', body: 'Low oily-fish intake is often linked to this signal.' },
    { name: 'B-Complex', body: 'Mid-day energy dips are often linked to this group.' },
    { name: 'Gut / Probiotic', body: 'Irregular digestion is often linked to microbiome balance.' },
    { name: 'Iron / Ferritin', body: 'Breathlessness on stairs is often linked to iron stores.' },
] as const;

export const PACKAGE_DETAILS = [
    {
        title: 'At least 5 supplements · 1-month kit',
        body: 'You receive at least five targeted supplements for the month. Your blood work decides the final combination and doses — never a generic multivitamin.',
    },
    {
        title: 'Doctor + nutritionist consultation',
        body: 'One consultation call each month to review your progress, answer dosage questions and guide the next refinement of your kit.',
    },
    {
        title: 'One price — ₹2,000, whatever it takes',
        body: 'Whether your body needs 5 supplements or more, your introductory price stays ₹2,000. No per-supplement pricing or checkout upsells.',
        note: 'GMP-certified, FSSAI-approved and third-party tested — with no compromise on ingredient quality or efficacy.',
    },
] as const;

export const NEXT_STEPS = [
    {
        when: 'Day 0',
        title: 'Order & markers',
        body: 'Order today; Thyrocare collects your markers at home, or you upload a recent report.',
    },
    {
        when: 'Days 1–30',
        title: 'Your daily ritual',
        body: 'One labelled sachet a day, printed with your name and the day number.',
    },
    {
        when: 'Day 30',
        title: 'Review & re-analysis',
        body: 'Our supplement team reviews your progress and re-reads your markers with you.',
    },
    {
        when: 'Months 2–3',
        title: 'Refined kit',
        body: 'Your formulation adapts to your new numbers. Most bodies need about 3 months of consistent, blood-guided dosing to see real change.',
    },
] as const;

export const FOUNDER_POINTS = [
    'Under-dosing wastes months and money.',
    'Over-dosing can quietly harm you.',
    'Your markers set the exact, safe dose.',
    'You never get less just because it costs us more.',
] as const;

export const TEAM = [
    {
        name: 'Dr. Ananya Rao',
        role: 'Physician, clinical sign-off',
        creds: 'MBBS, MD (Internal Medicine)',
        blurb: 'Reads your markers alongside medication and history, and signs the final formulation.',
        img: PLAN_ASSETS.teamDoctor,
        alt: 'Portrait of Dr. Ananya Rao, Physician, clinical sign-off at Uveraa',
    },
    {
        name: 'Dr. Kabir Menon',
        role: 'Pharmacologist, safety review',
        creds: 'PharmD, Clinical Pharmacology',
        blurb: 'Checks every nutrient for interactions, upper limits and timing conflicts.',
        img: PLAN_ASSETS.teamPharmacologist,
        alt: 'Portrait of Dr. Kabir Menon, Pharmacologist, safety review at Uveraa',
    },
    {
        name: 'Ritika Sharma',
        role: 'Clinical nutritionist',
        creds: 'MSc Clinical Nutrition, RD',
        blurb: 'Translates markers and daily habits into doses you can actually keep up with.',
        img: PLAN_ASSETS.teamNutritionist,
        alt: 'Portrait of Ritika Sharma, Clinical nutritionist at Uveraa',
    },
] as const;

export const TEAM_GUARANTEES = [
    'No sachet is filled before a doctor signs your formulation.',
    'Every nutrient is checked against your medication for interactions.',
    'Doses stay within recognised safe upper limits — never mega-dosed to look impressive.',
    'Your markers and report stay private and are used only to build your package.',
] as const;

export const COMPARE_ROWS = [
    ['Take a multivitamin and hope', 'Dose set by your blood'],
    ['Same formula for everyone', 'Built for {name}'],
    ['5–6 bottles', 'One daily sachet'],
    ['Set once, forever', 'Refined every month'],
    ['No one checks interactions', 'Doctor + pharmacologist signed'],
] as const;

export const REVIEWS = [
    {
        initials: 'RI',
        name: 'Rohit Iyer',
        place: 'Bengaluru',
        tenure: '2 months in',
        stars: 5,
        quote:
            "I'd been on three random bottles for a year. The panel showed my Vitamin D was the real problem — one sachet a day and the 4pm crash is gone.",
        marker: 'Vitamin D 14 → 38 ng/mL',
    },
    {
        initials: 'SK',
        name: 'Sneha Kulkarni',
        place: 'Pune',
        tenure: '3 months in',
        stars: 5,
        quote:
            'The doctor call before dispatch is what sold me. They changed my iron dose because of my thyroid medication.',
        marker: 'Ferritin 11 → 34 ng/mL',
    },
    {
        initials: 'AV',
        name: 'Aman Verma',
        place: 'Delhi',
        tenure: '6 weeks in',
        stars: 4,
        quote:
            'Sachets are genuinely easier than juggling bottles while travelling. Wish the app had reminders sooner.',
        marker: 'B12 189 → 402 pg/mL',
    },
    {
        initials: 'PN',
        name: 'Priya Nair',
        place: 'Kochi',
        tenure: '4 months in',
        stars: 5,
        quote:
            'Sleeping through the night again. The monthly refinement actually changed my magnesium after the second panel.',
        marker: 'Sleep score 31 → 62',
    },
] as const;

export const FAQS: { q: string; a: string }[] = [
    {
        q: 'What happens right after I pay?',
        a: 'You unlock Part 2 of the questionnaire (~40%). After you finish it, we schedule blood work (or check your uploaded report), a doctor signs your formulation, and your 30-day kit ships in 5–7 working days after sign-off.',
    },
    {
        q: 'Why do I need blood work at all?',
        a: 'Questionnaire answers surface likely deficiency signals. Blood markers confirm them so doses stay exact and safe — never guesswork from lifestyle answers alone.',
    },
    {
        q: 'What does ₹2,000 cover, and what is the ₹999 for?',
        a: '₹2,000 is the introductory price of your personalized 30-day supplement package and kit, however many actives your body turns out to need. The ₹999 is Thyrocare home collection for a 74+ biomarker panel, down from ₹2,200. Upload a recent report instead and you pay the ₹2,000 alone.',
    },
    {
        q: 'Should I schedule blood work or upload my existing report?',
        a: 'Upload if you have a full panel from the last 60 days. Otherwise book Thyrocare home collection — we need current markers before sachets are filled.',
    },
    {
        q: 'What is the refund promise?',
        a: 'If a doctor decides you do not need supplementation yet, the package portion is refunded to your original payment method within 7 working days.',
    },
    {
        q: 'Is this safe with my medication?',
        a: 'A physician and pharmacologist review every nutrient against your medication and history before anything ships. Doses stay within recognised safe upper limits.',
    },
    {
        q: 'How does monthly refinement work?',
        a: 'Each cycle we re-check markers and habits, then refine doses. You are never locked into a formula that stopped fitting you.',
    },
];

export const GALLERY = [
    {
        src: PLAN_ASSETS.product1,
        alt: 'Closed orange Uveraa kit beside a personalized daily sachet',
        label: 'Show closed kit',
    },
    {
        src: PLAN_ASSETS.product2,
        alt: 'Uveraa kit open, showing personalized daily sachets inside the lid',
        label: 'Show open kit',
    },
    {
        src: PLAN_ASSETS.product3,
        alt: 'Personalized daily sachets, each printed with a name and day number',
        label: 'Show daily sachets',
    },
    {
        src: PLAN_ASSETS.product4,
        alt: 'Close-up of the sachet label showing ingredients and timing',
        label: 'Show quality details',
    },
] as const;
