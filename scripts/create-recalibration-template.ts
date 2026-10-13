/**
 * Submits the `month_recalibration_invite` WhatsApp template to Meta for approval. Safe to re-run:
 * it does nothing if a template of that name already exists.
 *
 * Needs the live WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID, so run it where the app
 * runs:  cd ~/uveraa && npx tsx scripts/create-recalibration-template.ts
 */
import { createWhatsAppTemplate, listWhatsAppTemplates } from '@/lib/whatsapp/templates';
import { RECALIBRATION_INVITE_TEMPLATE } from '@/lib/recalibration/tick';

async function main() {
    const listed = await listWhatsAppTemplates();
    if (!listed.success) throw new Error(`Could not list templates: ${JSON.stringify(listed.error)}`);
    const existing = listed.templates?.find((t) => t.name === RECALIBRATION_INVITE_TEMPLATE);
    if (existing) {
        console.log(`Already exists: ${existing.name} (${existing.language}) — ${existing.status}`);
        return;
    }
    const result = await createWhatsAppTemplate({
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
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.success) process.exit(1);
}
main();
