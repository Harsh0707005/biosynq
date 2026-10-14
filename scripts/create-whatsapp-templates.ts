/**
 * Submits the WhatsApp templates added with the monthly check-in and the Part 2 invite
 * (`month_recalibration_invite`, `questionnaire_part2_invite`, `ai_credits_exhausted`) to Meta for approval. Safe to re-run:
 * it does nothing if a template of that name already exists.
 *
 * Needs the live WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID, so run it where the app
 * runs:  cd ~/uveraa && npx tsx scripts/create-whatsapp-templates.ts
 */
import { createWhatsAppTemplate, listWhatsAppTemplates } from '@/lib/whatsapp/templates';
import { RECALIBRATION_INVITE_TEMPLATE } from '@/lib/recalibration/tick';
import { PART2_INVITE_TEMPLATE } from '@/lib/whatsapp/journey/questionnairePart2Invite';
import { AI_CREDITS_TEMPLATE } from '@/lib/ops/aiCreditAlert';
import type { CreateWhatsAppTemplateInput } from '@/lib/whatsapp/templates';

const TEMPLATES: CreateWhatsAppTemplateInput[] = [
    {
        name: RECALIBRATION_INVITE_TEMPLATE,
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    "Hi {{1}}, it's almost time for your {{2}} plan.\n\n" +
                    'Take a few minutes to tell us how this month went. Our doctors use your answers to recalibrate your kit ' +
                    'around where you are now, so your next month fits you better.',
            },
            { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Start my check-in', url: 'https://uveraa.com/recalibrate' }] },
        ],
    },
    {
        name: PART2_INVITE_TEMPLATE,
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Hi {{1}}, your Uveraa assessment is 60% done.\n\n' +
                    'Finish the remaining 40% so our doctors can complete your personalised plan. It takes about 5 minutes, ' +
                    'and you pick up exactly where you left off.',
            },
            {
                type: 'BUTTONS',
                buttons: [
                    {
                        type: 'URL',
                        text: 'Continue my assessment',
                        url: 'https://uveraa.com/api/auth/whatsapp-link/{{1}}',
                        example: ['https://uveraa.com/api/auth/whatsapp-link/0123456789abcdef?to=smart'],
                    },
                ],
            },
        ],
    },
    {
        name: AI_CREDITS_TEMPLATE,
        category: 'UTILITY',
        language: 'en',
        allowCategoryChange: true,
        components: [
            {
                type: 'BODY',
                text:
                    'Uveraa alert: {{1}} API credits have run out.\n\n' +
                    'Plan generation and AI replies will keep failing until the balance is topped up.\n' +
                    'Add credits here: {{2}}',
                example: { body_text: [['OpenAI', 'https://platform.openai.com/settings/organization/billing']] },
            } as never,
        ],
    },
];

async function main() {
    const listed = await listWhatsAppTemplates();
    if (!listed.success) throw new Error(`Could not list templates: ${JSON.stringify(listed.error)}`);
    let failed = false;
    for (const template of TEMPLATES) {
        const existing = listed.templates?.find((t) => t.name === template.name);
        if (existing) {
            console.log(`Already exists: ${existing.name} (${existing.language}) — ${existing.status}`);
            continue;
        }
        const result = await createWhatsAppTemplate(template);
        console.log(template.name, JSON.stringify(result, null, 2));
        if (!result.success) failed = true;
    }
    if (failed) process.exit(1);
}
main();
