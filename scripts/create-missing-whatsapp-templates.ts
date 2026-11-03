/**
 * Submits the three templates the app sends but which were never created on the WhatsApp
 * Business account: `kit_confirmation_request`, `blood_test_tomorrow_reminder` and
 * `blood_work_rescheduled`.
 *
 * Every send of these failed at Meta with "template name does not exist", which is what the
 * red error markers against kit_confirmation_request in the admin inbox were.
 *
 * The bodies below are copied from the specs written in each sender module, so the parameter
 * order here matches the parameters the code actually sends. Safe to re-run: a template that
 * already exists is skipped rather than resubmitted.
 *
 * Needs the live WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID:
 *   cd ~/uveraa && npx tsx scripts/create-missing-whatsapp-templates.ts
 */
import { createWhatsAppTemplate, listWhatsAppTemplates } from '@/lib/whatsapp/templates';
import type { CreateWhatsAppTemplateInput } from '@/lib/whatsapp/templates';
import { KIT_CONFIRMATION_TEMPLATE } from '@/lib/whatsapp/journey/kitConfirmationMessages';
import { BLOOD_TEST_REMINDER_TEMPLATE } from '@/lib/whatsapp/journey/bloodTestReminder';
import { BLOOD_TEST_RESCHEDULED_TEMPLATE } from '@/lib/whatsapp/journey/bloodTestScheduleMessages';

const TEMPLATES: CreateWhatsAppTemplateInput[] = [
    {
        // Quick reply must stay at index 0: the sender addresses it as button index '0'.
        name: KIT_CONFIRMATION_TEMPLATE,
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your Uveraa supplements are ready for your approval.\n\n' +
                    'Your doctor has chosen: {{2}}.\n\n' +
                    'Your current delivery details: {{3}}.\n\n' +
                    'Tap Approve to confirm, and we will prepare and dispatch your kit to this address. ' +
                    'To change the address or look at the plan first, open your dashboard and confirm it there.',
                example: {
                    body_text: [
                        [
                            'Asha',
                            'Magnesium Bisglycinate, Vitamin D3, Omega-3',
                            'Asha Verma, 12 MG Road, Indore, Madhya Pradesh, 452001, Phone 9876543210',
                        ],
                    ],
                },
            } as never,
            {
                type: 'BUTTONS',
                buttons: [
                    { type: 'QUICK_REPLY', text: 'Approve' },
                    { type: 'URL', text: 'Open dashboard', url: 'https://uveraa.com/dashboard' },
                ],
            },
        ],
    },
    {
        name: BLOOD_TEST_REMINDER_TEMPLATE,
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your Uveraa blood test is scheduled for tomorrow, {{2}}, between {{3}}.\n\n' +
                    'To get an accurate result:\n' +
                    '- Fast for 12 hours before your sample. Plain water is fine.\n' +
                    '- Do not take biotin (hair, skin and nail supplements) for 48 hours before the test.\n' +
                    '- Take your regular medicines unless your doctor has told you otherwise.\n' +
                    '- Keep your phone nearby so our team can reach you.\n\n' +
                    'Questions? Just reply here.',
                example: { body_text: [['Asha', 'Tuesday, 4 November', '7:00 AM and 9:00 AM']] },
            } as never,
        ],
    },
    {
        name: BLOOD_TEST_RESCHEDULED_TEMPLATE,
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your Uveraa blood test has been rescheduled to {{2}}, between {{3}}.\n\n' +
                    'Please keep your phone nearby, and remember to fast for 12 hours before your sample ' +
                    '(plain water is fine). If this time does not work for you, just reply here.',
                example: { body_text: [['Asha', 'Tuesday, 4 November', '7:00 AM and 9:00 AM']] },
            } as never,
        ],
    },
];

async function main() {
    const existing = await listWhatsAppTemplates();
    if (!existing.success) {
        // Without the list we cannot tell what is already there, and resubmitting a live
        // template is worse than doing nothing.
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
            console.log(`FAILED   ${template.name} — ${JSON.stringify(result.error)}`);
        }
    }
}

main()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error(err);
        process.exit(1);
    });
