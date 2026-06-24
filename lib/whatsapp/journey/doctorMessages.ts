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

const BASE_URL = (process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '');

/**
 * Sends a "new case ready for review" WhatsApp notification to a doctor.
 * Uses a Meta-approved template with a dynamic "View IPD" CTA button.
 *
 * @param doctorPhone  E.164 or local format — normalised internally
 * @param doctorName   First name or full name for the greeting
 * @param patientName  Patient's name shown in the body
 * @param ipdId        IPD record ID used to build the deep-link URL suffix
 */
export async function sendDoctorNewCaseNotification(
    doctorPhone: string,
    doctorName: string,
    patientName: string,
    ipdId: string,
): Promise<void> {
    // Dynamic URL suffix passed as the button parameter.
    // Meta appends this to the static base URL defined in the template.
    // Full resolved URL → https://uveraa.com/doctor/cases/<ipdId>
    const urlSuffix = ipdId;

    await sendWhatsAppTemplateMessage(doctorPhone, {
        templateName: DOCTOR_NEW_CASE_TEMPLATE_NAME,
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: doctorName },
                    { type: 'text', text: patientName },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: urlSuffix }],
            },
        ],
    });
}

/**
 * Notifies all active doctors that a new IPD has been released for review.
 * Silently skips doctors without a phone number on file.
 */
export async function notifyAllDoctorsNewCase(patientName: string, ipdId: string): Promise<void> {
    const doctors = await prisma.doctor.findMany({
        where: { isActive: true, phone: { not: null } },
        select: { name: true, phone: true },
    });

    await Promise.allSettled(
        doctors.map((doc) =>
            sendDoctorNewCaseNotification(doc.phone!, doc.name, patientName, ipdId),
        ),
    );
}
