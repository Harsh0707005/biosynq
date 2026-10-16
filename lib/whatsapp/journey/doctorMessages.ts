import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { prisma } from '@/lib/prisma/db';

/**
 * Template name — to be filled in once the Meta template is approved.
 * The template must have:
 *   • Body: "Hi {{1}}, a new IPD case is ready for your review. Patient: {{2}}"
 *   • CTA button (URL type): "View IPD" → https://uveraa.com/doctor/cases/{{1}}
 *     (Meta appends the dynamic suffix passed in the button parameter)
 *
 * Sample link to upload when creating the template in Meta Business Manager:
 *   https://uveraa.com/doctor/cases/sample123
 */
// Meta template ID: 2236267890478062
const DOCTOR_NEW_CASE_TEMPLATE_NAME = 'ipd_doctor_notification';

// Approved on Meta under 'en' (not 'en_US', the account default) — set explicitly to avoid
// depending on the runtime en_US→en retry, which can get cut off in fire-and-forget contexts.
const DOCTOR_NEW_CASE_TEMPLATE_LANGUAGE = 'en';

export async function sendDoctorNewCaseNotification(
    doctorPhone: string,
    ipdId: string,
): Promise<void> {
    await sendWhatsAppTemplateMessage(doctorPhone, {
        templateName: DOCTOR_NEW_CASE_TEMPLATE_NAME,
        languageCode: DOCTOR_NEW_CASE_TEMPLATE_LANGUAGE,
        // The admin has the chat open when they release a case; the doctor is still told.
        bypassAutomationPause: true,
        components: [
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: ipdId }],
            },
        ],
    });
}

export async function notifyAllDoctorsNewCase(ipdId: string): Promise<void> {
    const doctors = await prisma.doctor.findMany({
        where: { isActive: true, phone: { not: null } },
        select: { phone: true },
    });

    await Promise.allSettled(
        doctors.map((doc) => sendDoctorNewCaseNotification(doc.phone!, ipdId)),
    );
}
