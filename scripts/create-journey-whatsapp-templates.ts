/**
 * The templates from the "New user journey templates (utility+marketing)" spec that did not yet
 * exist on the WhatsApp Business account.
 *
 * Only genuinely new ones are here. Five names in that spec already exist under a different
 * name and are approved, so creating them again would just add a duplicate:
 *
 *   spec name                      already on the account as
 *   blood_work_uploaded_user   ->  blood_work_uploaded
 *   insufficient_markers_dynamic -> insufficient_blood_markers
 *   questionnaire_part2        ->  questionnaire_part2_invite
 *   questionnaire_part2_reminder-> part2_questionnaire_reminder
 *   blood_work_reminder        ->  blood_test_tomorrow_reminder
 *
 * The ₹2,999 in checkout_drop_off_24hrs is the with-bloodwork price: PLAN_PACKAGE_PRICE_INR
 * (2000) plus PLAN_BLOOD_PRICE_INR (999) for the Thyrocare home collection. Someone who uploads
 * a recent report pays the package alone, which is what that template's last line offers.
 *
 * Creating a template does not make it send: each still needs an automation wired to it. The
 * eight marketing ones in particular need checkout and questionnaire drop-off tracking that
 * does not exist yet. They are submitted now because Meta review takes time.
 *
 *   cd ~/uveraa && npx tsx scripts/create-journey-whatsapp-templates.ts
 */
import { createWhatsAppTemplate, listWhatsAppTemplates } from '@/lib/whatsapp/templates';
import type { CreateWhatsAppTemplateInput } from '@/lib/whatsapp/templates';

const DASHBOARD = 'https://uveraa.com/dashboard';
const PLAN = 'https://uveraa.com/plan';
const QUIZ = 'https://uveraa.com/quiz';

const TEMPLATES: CreateWhatsAppTemplateInput[] = [
    // ---------------------------------------------------------------- utility
    {
        name: 'blood_work_upload_thyrocare',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your blood report from Thyrocare is in.\n\n' +
                    'Our clinical team is now reviewing your profile and building your personalised supplement kit. ' +
                    'We will message you as soon as it is ready. You can view and download your blood report any ' +
                    'time from your dashboard.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Open my dashboard', url: DASHBOARD }] },
        ],
    },
    {
        name: 'blood_work_4_months_older',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your blood report is older than 4 months, so it may not reflect where your body is today.\n\n' +
                    'Upload a report from the last 4 months, or book a Thyrocare home test with us.',
                example: { body_text: [['Asha']] },
            } as never,
            {
                type: 'BUTTONS',
                buttons: [
                    { type: 'QUICK_REPLY', text: 'Schedule blood test' },
                    { type: 'QUICK_REPLY', text: 'Upload blood report' },
                ],
            },
        ],
    },
    {
        name: 'blood_work_accepted',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your blood report has everything we need.\n\n' +
                    'Our clinical team is now reviewing it with your assessment to build your personalised ' +
                    'supplement kit. We will message you as soon as it is ready.',
                example: { body_text: [['Asha']] },
            } as never,
        ],
    },
    {
        name: 'final_personalized_stack',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, thank you for confirming your kit. Order ID: {{2}}.\n\n' +
                    'We will dispatch it within the next 24 hours and share the tracking details as soon as it is shipped.',
                example: { body_text: [['Asha', 'UV-ORD1113-0260']] },
            } as never,
        ],
    },
    {
        name: 'blood_report_name_mismatch',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, the name on the blood report you uploaded ({{2}}) does not match the name on your ' +
                    'Uveraa profile ({{3}}).\n\n' +
                    'Please confirm whether this report belongs to you.',
                example: { body_text: [['Asha', 'Asha V Verma', 'Asha Verma']] },
            } as never,
            {
                type: 'BUTTONS',
                buttons: [
                    { type: 'QUICK_REPLY', text: "Yes, it's my report" },
                    { type: 'QUICK_REPLY', text: 'Upload new report' },
                ],
            },
        ],
    },

    // ------------------------------------------------------------------ admin
    {
        name: 'admin_kit_confirmation_notification',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Kit confirmed by user.\n\nName: {{1}}\nPhone: {{2}}\nOrder ID: {{3}}\n\n' +
                    'Please proceed with packing and dispatch within 24 hours.',
                example: { body_text: [['Asha Verma', '+919876543210', 'UV-ORD1113-0260']] },
            } as never,
        ],
    },
    {
        name: 'admin_stack_approved_by_doctor',
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Doctor approval completed.\n\nName: {{1}}\nPhone: {{2}}\nOrder ID: {{3}}\n\n' +
                    'The stack has been approved by the clinical team. Please release it to the user.',
                example: { body_text: [['Asha Verma', '+919876543210', 'UV-ORD1113-0260']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Open admin', url: 'https://uveraa.com/admin' }] },
        ],
    },

    // -------------------------------------------------------------- marketing
    {
        name: 'checkout_drop_off_1hr',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your answers gave us a guess. Your blood gives us the answer.\n\n' +
                    'Right now your plan is built on what you told us. One home blood draw by Thyrocare, at a time ' +
                    'you pick, and our clinical team builds every sachet from what is actually going on inside you.\n\n' +
                    'Your checkout is saved.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Finish my plan', url: PLAN }] },
        ],
    },
    {
        name: 'checkout_drop_off_24hrs',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, some quick math.\n\n' +
                    'A blood panel like yours costs about ₹3,000 at a lab. That is just the test.\n\n' +
                    'At Uveraa, ₹2,999 gets you the panel collected at home by Thyrocare, our clinical team reading ' +
                    'it with your answers, and your 30 days of sachets built from your blood work. No subscription.\n\n' +
                    'Have a report from the last 4 months? Upload it and skip the test fee.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'See my plan', url: PLAN }] },
        ],
    },
    {
        name: 'checkout_drop_off_72_hrs',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, here is what actually arrives at your door.\n\n' +
                    '30 daily sachets, each one built from your blood and answers, labelled by the time of day you ' +
                    'take it. No jars, no counting pills.\n\nEvery month, your plan adjusts as you do.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'See my plan', url: PLAN }] },
        ],
    },
    {
        name: 'checkout_drop_off_7_days',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, last week you told us {{2}} has been bothering you.\n\n' +
                    'Your answers point to a few possible reasons. Your blood shows which one it actually is. ' +
                    'That is the difference between taking supplements and taking the right ones.\n\n' +
                    'Last reminder from us. Your checkout stays saved.',
                example: { body_text: [['Asha', 'low energy']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'See my plan', url: PLAN }] },
        ],
    },
    {
        name: 'q_aire_drop_off_1_1hr',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, life interrupted? You started your Uveraa assessment and stopped partway.\n\n' +
                    'No problem, your answers are saved exactly where you left them. Finish it and you will see your ' +
                    'free preliminary report: a first read on what your body may be short on, before any blood test.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Continue my assessment', url: QUIZ }] },
        ],
    },
    {
        name: 'q_aire_drop_off_1_24hr',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, how have your energy, sleep and focus been this week?\n\n' +
                    'That is the kind of thing your assessment asks. A few honest minutes, and our clinical team gets ' +
                    'a first picture of you, ready to be confirmed by your blood.\n\nIt is free, and your progress is saved.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Pick up where I left', url: QUIZ }] },
        ],
    },
    {
        name: 'q_aire_drop_off_80_1hr',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, you are 80% through your assessment.\n\n' +
                    'A few questions left. Then your preliminary report is ready, built from everything you have ' +
                    'already told us.\n\nYour answers are saved.',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Finish my assessment', url: QUIZ }] },
        ],
    },
    {
        name: 'q_aire_drop_off_80_24hrs',
        category: 'MARKETING',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, you are already 80% through your Uveraa questionnaire.\n\n' +
                    'Just the final 20% left to tell us a little more about you. Those answers sit alongside your ' +
                    'blood work to help our clinical team understand your supplement needs.\n\nShall we finish it?',
                example: { body_text: [['Asha']] },
            } as never,
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Finish my assessment', url: QUIZ }] },
        ],
    },
];

async function main() {
    const existing = await listWhatsAppTemplates();
    if (!existing.success) {
        console.error('Could not list existing templates:', JSON.stringify(existing.error));
        process.exit(1);
    }
    const names = new Set((existing.templates ?? []).map((t) => t.name));

    for (const template of TEMPLATES) {
        if (names.has(template.name)) {
            console.log(`SKIP     ${template.name} — already on the account`);
            continue;
        }
        const result = await createWhatsAppTemplate(template);
        if (result.success) {
            console.log(`SUBMIT   ${template.name} — ${result.template?.status ?? 'PENDING'}`);
        } else {
            const e = result.error as { error?: { error_user_msg?: string; message?: string } } | undefined;
            console.log(`FAILED   ${template.name} — ${e?.error?.error_user_msg ?? e?.error?.message ?? JSON.stringify(result.error).slice(0, 200)}`);
        }
    }
}

main()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error(err);
        process.exit(1);
    });
