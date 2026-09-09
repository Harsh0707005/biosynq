/**
 * Shared quick-reply button ids and the canned flows that use them.
 *
 * WhatsApp reply buttons carry an id and a title (20 chars max, 3 buttons max). Taps come
 * back on the webhook as interactiveReplyId / interactiveReplyTitle, so ids are matched
 * first and the title is only a fallback for buttons defined inside Meta templates.
 */

export const QR = {
    knowTest: 'uv_know_test',
    bookBlood: 'uv_book_blood',
    talkTeam: 'uv_talk_team',
    bookYes: 'uv_book_yes',
    bookNo: 'uv_book_no',
} as const;

/** Prefix for buttons the agent generates on the fly, so they can be told apart from template CTAs. */
export const AGENT_BUTTON_PREFIX = 'uv_agent_';

export const GREETING_RE =
    /^\s*(hi+|hey+|hello+|helo+|hii+|yo|namaste|namaskar|good\s+(morning|afternoon|evening)|start|hi\s+uveraa|hello\s+uveraa)\b[\s!.?,]*$/i;

export function isGreeting(text: string): boolean {
    return GREETING_RE.test(text.trim());
}

export const KNOW_TEST_RE = /^\s*know\s*test\s*$/i;

export function isKnowTest(text: string): boolean {
    return KNOW_TEST_RE.test(text.trim());
}

/** Welcome copy. The trailing question is answered by the buttons sent alongside it. */
export function greetingBody(questionnaireLink: string): string {
    return [
        'Hi!',
        'Welcome to Uveraa.',
        '',
        "I'm here to help you with anything related to your personalized health journey, whether it's completing your questionnaire, booking a blood test, uploading your blood report, or answering any questions you may have.",
        '',
        `Pick up where you left off: ${questionnaireLink}`,
        '',
        'How can I assist you today?',
    ].join('\n');
}

export const GREETING_BUTTONS = [
    { id: QR.knowTest, title: 'Know Test' },
    { id: QR.bookBlood, title: 'Book blood test' },
    { id: QR.talkTeam, title: 'Talk to team' },
];

/**
 * Panel breakdown. Counts sum to 74 across the eight panels listed below
 * (5 + 30 + 4 + 7 + 10 + 12 + 3 + 3).
 */
export const KNOW_TEST_BODY = [
    'Your Uveraa blood test covers 74 markers across 8 panels:',
    '',
    '🧬 Wellness (5) — HbA1c, hs-CRP, Testosterone, Vitamin B12, Vitamin D',
    '🩸 Complete Hemogram (30) — Full blood count, RBC, WBC, Platelets, Hemoglobin + 26 more',
    '⚙️ Iron Deficiency (4) — Iron, TIBC, Transferrin Saturation, UIBC',
    '🫘 Renal (7) — Creatinine, Uric Acid, BUN, Calcium + more',
    '❤️ Lipid (10) — Total Cholesterol, HDL, LDL, Triglycerides, VLDL + more',
    '🫀 Liver (12) — SGOT, SGPT, GGT, Bilirubin, Albumin + more',
    '⚡ Electrolytes (3) — Sodium, Potassium, Chloride',
    '🦋 Thyroid (3) — T3, T4, TSH',
    '',
    '74 data points. One visit. Your complete picture.',
].join('\n');

export const KNOW_TEST_PROMPT = 'Would you like to schedule the blood test with us?';

export const YES_NO_BUTTONS = [
    { id: QR.bookYes, title: 'Yes' },
    { id: QR.bookNo, title: 'No' },
];

export const BOOKING_ADDRESS_PROMPT = 'Please share your complete address with pincode.';
export const BOOKING_DATETIME_PROMPT = 'Please confirm your preferred date & time.';
