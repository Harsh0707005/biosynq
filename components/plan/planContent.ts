export const PLAN_ASSETS = {
    boxOpen: '/plan-assets/box-open.png',
    boxClosed: '/plan-assets/box-closed.png',
    flatlay: '/plan-assets/flatlay-sachets.png',
    boxLifestyle: '/plan-assets/box-lifestyle.jpg',
    howBanner: '/plan-assets/lifestyle-how-banner.jpg',
    morning: '/plan-assets/lifestyle-morning.jpg',
    onePouch: '/plan-assets/one-pouch-vs-bottles.jpg',
    teamDoctor: '/plan-assets/team-doctor.jpg',
    teamPharmacologist: '/plan-assets/team-pharmacologist.jpg',
    teamNutritionist: '/plan-assets/team-nutritionist.jpg',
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
    'Dashboard access',
    'Monthly refinement',
    'WhatsApp support',
] as const;

export const HOW_STEPS = [
    {
        n: '01',
        title: 'Choose how we read your markers',
        body: 'Book a home collection or upload a recent report for automatic checking.',
    },
    {
        n: '02',
        title: 'Your daily sachets are filled',
        body: 'Your markers, medication and habits guide the exact nutrients and doses.',
    },
    {
        n: '03',
        title: 'A doctor finalizes it, then it ships',
        body: 'Dispatch is 5–7 working days after doctor sign-off — never before.',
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
            "I'd been on three random bottles for a year. The panel showed my D was the real problem — one sachet a day and the 4pm crash is gone.",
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
        q: 'What does ₹2,000 cover?',
        a: '₹2,000 is the flat introductory price for everyone. It covers your personalized 30-day supplement package and kit, and your blood work: either Thyrocare home collection (74+ biomarkers) or uploading a recent report. There is nothing extra to pay either way.',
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
        src: PLAN_ASSETS.boxClosed,
        alt: 'Uveraa kit box with a personalized daily sachet',
        label: 'Show box',
    },
    {
        src: PLAN_ASSETS.boxOpen,
        alt: 'Uveraa kit open, showing personalized daily sachets inside the lid',
        label: 'Show open box',
    },
    {
        src: PLAN_ASSETS.flatlay,
        alt: 'Flat lay of personalized daily sachets',
        label: 'Show sachets',
    },
] as const;
