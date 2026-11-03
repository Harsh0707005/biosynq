import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { prisma } from '@/lib/prisma/db';
import { sendEmail } from '@/lib/email/resend';
import { appBaseUrl, escapeHtml, renderBrandedEmail } from '@/lib/email/brandedLayout';
import { logAppError } from '@/lib/logging/appErrorLog';

/**
 * Meta template: `admin_ipd_message` (language: en)
 *
 * Body:
 *   New IPD ready for review.
 *
 *   Patient: {{1}}
 *
 *   Tap below to open the IPD on the admin panel.
 *
 * CTA button (URL):
 *   Label: "Open IPD"
 *   URL:   https://uveraa.com/admin/ipds/{{1}}
 *
 * Sample URL for Meta Business Manager:
 *   https://uveraa.com/admin/ipds/sample123
 *
 * API params:
 *   body {{1}}  → patient display name
 *   button {{1}} → IPD id (appended as URL suffix)
 */
const ADMIN_NEW_IPD_TEMPLATE_NAME = 'admin_ipd_message';
const ADMIN_NEW_IPD_TEMPLATE_LANGUAGE = 'en';

/**
 * Meta template: `admin_schedule_bw_notification` (language: en)
 *
 * Body:
 *   New blood test scheduled with Thyrocare.
 *
 *   Patient: {{1}}
 *   Phone: {{2}}
 *   Date: {{3}}
 *   Slot: {{4}}
 *   Address: {{5}}
 *   Payment: {{6}}
 *
 *   Tap below to open this patient's IPD.
 *
 * CTA button (URL):
 *   Label: "Open IPD"
 *   URL:   https://uveraa.com/admin/ipds/by-user/{{1}}
 *
 * Sample URL for Meta Business Manager:
 *   https://uveraa.com/admin/ipds/by-user/sample123
 *
 * API params:
 *   body {{1}}..{{6}} → patient name, phone, date, slot, address, payment type
 *   button {{1}}      → user id (resolved to their latest IPD by the redirect page)
 */
const ADMIN_BLOOD_BOOKING_TEMPLATE_NAME = 'admin_schedule_bw_notification';
const ADMIN_BLOOD_BOOKING_TEMPLATE_LANGUAGE = 'en';

/**
 * Meta template: `admin_bw_updated_notification` (language: en_US)
 *
 * Body:
 *   Blood test appointment updated.
 *
 *   Patient: {{1}}
 *   Phone: {{2}}
 *   Previous date: {{3}}
 *   Previous slot: {{4}}
 *   New date: {{5}}
 *   New slot: {{6}}
 *   Address: {{7}}
 *
 *   Tap below to open this patient's IPD.
 *
 * CTA button (URL):
 *   Label: "Open IPD"
 *   URL:   https://uveraa.com/admin/ipds/by-user/{{1}}
 *
 * API params:
 *   body {{1}}..{{7}} → patient name, phone, old date, old slot, new date, new slot, address
 *   button {{1}}      → user id
 */
const ADMIN_BLOOD_UPDATED_TEMPLATE_NAME = 'admin_bw_updated_notification';
const ADMIN_BLOOD_UPDATED_TEMPLATE_LANGUAGE = 'en_US';

/**
 * Meta template: `admin_bw_cancelled_notification` (language: en_US)
 *
 * Body:
 *   A patient cancelled their Thyrocare home collection.
 *
 *   Patient: {{1}}
 *   Phone: {{2}}
 *   Scheduled date: {{3}}
 *   Scheduled slot: {{4}}
 *   Address: {{5}}
 *
 *   Tap below to open this patient's IPD.
 *
 * CTA button (URL):
 *   Label: "Open IPD"
 *   URL:   https://uveraa.com/admin/ipds/by-user/{{1}}
 *
 * API params:
 *   body {{1}}..{{5}} → patient name, phone, previously scheduled date, slot, address
 *   button {{1}}      → user id
 */
const ADMIN_BLOOD_CANCELLED_TEMPLATE_NAME = 'admin_bw_cancelled_notification';
const ADMIN_BLOOD_CANCELLED_TEMPLATE_LANGUAGE = 'en_US';

/**
 * Meta template: `admin_bw_uploaded_notification` (language: en)
 *
 * Body:
 *   New blood report uploaded by a patient.
 *
 *   Patient: {{1}}
 *   Phone: {{2}}
 *   File: {{3}}
 *
 *   Tap below to open this patient's IPD.
 *
 * CTA button (URL):
 *   Label: "Open IPD"
 *   URL:   https://uveraa.com/admin/ipds/by-user/{{1}}
 *
 * API params:
 *   body {{1}}..{{3}} → patient name, phone, uploaded filename
 *   button {{1}}      → user id
 */
const ADMIN_BLOOD_UPLOAD_TEMPLATE_NAME = 'admin_bw_uploaded_notification';
const ADMIN_BLOOD_UPLOAD_TEMPLATE_LANGUAGE = 'en';

/**
 * Meta template: `admin_ops_order_notification` (language: en)
 *
 * Body:
 *   New paid order in Ops.
 *
 *   Patient: {{1}}
 *   Phone: {{2}}
 *   Order: {{3}}
 *   Amount: {{4}}
 *
 *   Tap below to open it in the Ops panel.
 *
 * CTA button (URL):
 *   Label: "Open Ops"
 *   URL:   https://uveraa.com/admin/ops?q={{1}}
 *
 * Sample URL:
 *   https://uveraa.com/admin/ops?q=UV00042
 *
 * API params:
 *   body {{1}}..{{4}} → patient name, phone, UV order id, amount label
 *   button {{1}}      → UV order id (pre-fills Ops search)
 */
const ADMIN_OPS_ORDER_TEMPLATE_NAME = 'admin_ops_order_notification';
const ADMIN_OPS_ORDER_TEMPLATE_LANGUAGE = 'en';

function asStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
}

/**
 * Meta rejects template parameters containing newlines, tabs or 4+ consecutive spaces,
 * and caps them at 1024 characters.
 */
function templateParam(value: string | null | undefined, fallback = '—'): string {
    const cleaned = (value ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return fallback;
    return cleaned.length > 500 ? `${cleaned.slice(0, 497)}...` : cleaned;
}

async function loadAdminRecipients(): Promise<{ emails: string[]; phones: string[] }> {
    const settings = await prisma.adminNotificationSettings.findUnique({
        where: { id: 'singleton' },
    });
    if (!settings) return { emails: [], phones: [] };
    return {
        emails: asStringArray(settings.emails),
        phones: asStringArray(settings.phones),
    };
}

export async function sendAdminNewIpdWhatsApp(
    phone: string,
    patientName: string,
    ipdId: string,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_NEW_IPD_TEMPLATE_NAME,
        languageCode: ADMIN_NEW_IPD_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'ipd',
        components: [
            {
                type: 'body',
                parameters: [{ type: 'text', text: patientName }],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: ipdId }],
            },
        ],
    });
}

async function sendAdminNewIpdEmail(
    emails: string[],
    patientName: string,
    ipdId: string,
): Promise<void> {
    if (emails.length === 0) return;

    const url = `${appBaseUrl()}/admin/ipds/${ipdId}`;
    const safeName = escapeHtml(patientName);

    await sendEmail({
        to: emails,
        subject: `New IPD ready — ${patientName}`,
        text: `A new IPD has been generated for ${patientName}.\n\nOpen it here: ${url}`,
        html: renderBrandedEmail({
            eyebrow: 'Admin alert',
            headline: 'New IPD ready for review',
            bodyHtml: `<p style="margin:0 0 12px;color:#555555;font-size:15px;line-height:1.5;">A new IPD has been generated for <strong style="color:#111111;">${safeName}</strong>.</p>`,
            cta: { label: 'Open IPD', href: url },
        }),
        templateKey: 'admin_new_ipd',
        messageType: 'ipd',
        meta: { ipdId, patientName },
    });
}

/**
 * Notify configured admin phones (WhatsApp) + emails when a new IPD finishes generating.
 * Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsNewIpd(ipdId: string, patientName: string): Promise<void> {
    try {
        const { emails, phones } = await loadAdminRecipients();
        if (emails.length === 0 && phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        const name = patientName?.trim() || 'Unknown patient';

        await Promise.allSettled([
            ...phones.map((phone) =>
                sendAdminNewIpdWhatsApp(phone, name, ipdId).catch((err) => {
                    logAppError('whatsapp.admin.new_ipd', err, { phone, ipdId });
                }),
            ),
            sendAdminNewIpdEmail(emails, name, ipdId).catch((err) => {
                logAppError('email.admin.new_ipd', err, { ipdId, emailCount: emails.length });
            }),
        ]);
    } catch (err) {
        logAppError('admin.notify_new_ipd', err, { ipdId });
    }
}

export interface BloodTestBookingDetails {
    userId: string;
    patientName: string;
    patientPhone: string | null;
    /** Date as the user picked it, e.g. "2026-08-04". */
    date: string;
    /** Slot as the user picked it, e.g. "07:00 AM - 08:00 AM". */
    time: string;
    address: string;
    paymentType: string;
}

async function sendAdminBloodBookingWhatsApp(
    phone: string,
    details: BloodTestBookingDetails,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_BLOOD_BOOKING_TEMPLATE_NAME,
        languageCode: ADMIN_BLOOD_BOOKING_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'bloodTest',
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(details.date) },
                    { type: 'text', text: templateParam(details.time) },
                    { type: 'text', text: templateParam(details.address) },
                    { type: 'text', text: templateParam(details.paymentType) },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: details.userId }],
            },
        ],
    });
}

async function sendAdminBloodBookingEmail(
    emails: string[],
    details: BloodTestBookingDetails,
): Promise<void> {
    if (emails.length === 0) return;

    const url = `${appBaseUrl()}/admin/ipds/by-user/${details.userId}`;
    const rows: Array<[string, string]> = [
        ['Patient', templateParam(details.patientName, 'Unknown patient')],
        ['Phone', templateParam(details.patientPhone)],
        ['Date', templateParam(details.date)],
        ['Slot', templateParam(details.time)],
        ['Address', templateParam(details.address)],
        ['Payment', templateParam(details.paymentType)],
    ];

    const rowsHtml = rows
        .map(
            ([label, value]) =>
                `<tr><td style="padding:6px 12px 6px 0;color:#8a8a84;font-size:13px;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#111111;font-size:14px;">${escapeHtml(value)}</td></tr>`,
        )
        .join('');

    await sendEmail({
        to: emails,
        subject: `Blood test scheduled — ${details.patientName}`,
        text: rows.map(([label, value]) => `${label}: ${value}`).join('\n') + `\n\nOpen IPD: ${url}`,
        html: renderBrandedEmail({
            eyebrow: 'Admin alert',
            headline: 'Blood test scheduled',
            intro: 'A patient booked a Thyrocare home collection.',
            bodyHtml: `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;">${rowsHtml}</table>`,
            cta: { label: 'Open IPD', href: url },
        }),
        templateKey: 'admin_blood_test_scheduled',
        messageType: 'bloodTest',
        userId: details.userId,
        meta: {
            patientName: details.patientName,
            patientPhone: details.patientPhone,
            date: details.date,
            time: details.time,
        },
    });
}

/**
 * Notify configured admin phones (WhatsApp) + emails when a user books a Thyrocare
 * home collection. Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsBloodTestScheduled(
    details: BloodTestBookingDetails,
): Promise<void> {
    try {
        const { emails, phones } = await loadAdminRecipients();
        if (emails.length === 0 && phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
            ...phones.map((phone) =>
                sendAdminBloodBookingWhatsApp(phone, details).catch((err) => {
                    logAppError('whatsapp.admin.blood_test_scheduled', err, {
                        phone,
                        userId: details.userId,
                    });
                }),
            ),
            sendAdminBloodBookingEmail(emails, details).catch((err) => {
                logAppError('email.admin.blood_test_scheduled', err, {
                    userId: details.userId,
                    emailCount: emails.length,
                });
            }),
        ]);
    } catch (err) {
        logAppError('admin.notify_blood_test_scheduled', err, { userId: details.userId });
    }
}

export interface BloodTestUpdateDetails {
    userId: string;
    patientName: string;
    patientPhone: string | null;
    oldDate: string;
    oldTime: string;
    newDate: string;
    newTime: string;
    address: string;
}

async function sendAdminBloodUpdatedWhatsApp(
    phone: string,
    details: BloodTestUpdateDetails,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_BLOOD_UPDATED_TEMPLATE_NAME,
        languageCode: ADMIN_BLOOD_UPDATED_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'bloodTest',
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(details.oldDate) },
                    { type: 'text', text: templateParam(details.oldTime) },
                    { type: 'text', text: templateParam(details.newDate) },
                    { type: 'text', text: templateParam(details.newTime) },
                    { type: 'text', text: templateParam(details.address) },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: details.userId }],
            },
        ],
    });
}

/**
 * Notify configured admin phones (WhatsApp) when a user reschedules a Thyrocare
 * home collection. Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsBloodTestUpdated(
    details: BloodTestUpdateDetails,
): Promise<void> {
    try {
        const { phones } = await loadAdminRecipients();
        if (phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled(
            phones.map((phone) =>
                sendAdminBloodUpdatedWhatsApp(phone, details).catch((err) => {
                    logAppError('whatsapp.admin.blood_test_updated', err, {
                        phone,
                        userId: details.userId,
                    });
                }),
            ),
        );
    } catch (err) {
        logAppError('admin.notify_blood_test_updated', err, { userId: details.userId });
    }
}

export interface BloodTestCancelDetails {
    userId: string;
    patientName: string;
    patientPhone: string | null;
    date: string;
    time: string;
    address: string;
}

async function sendAdminBloodCancelledWhatsApp(
    phone: string,
    details: BloodTestCancelDetails,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_BLOOD_CANCELLED_TEMPLATE_NAME,
        languageCode: ADMIN_BLOOD_CANCELLED_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'bloodTest',
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(details.date) },
                    { type: 'text', text: templateParam(details.time) },
                    { type: 'text', text: templateParam(details.address) },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: details.userId }],
            },
        ],
    });
}

/**
 * Notify configured admin phones (WhatsApp) when a user cancels a Thyrocare
 * home collection. Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsBloodTestCancelled(
    details: BloodTestCancelDetails,
): Promise<void> {
    try {
        const { phones } = await loadAdminRecipients();
        if (phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled(
            phones.map((phone) =>
                sendAdminBloodCancelledWhatsApp(phone, details).catch((err) => {
                    logAppError('whatsapp.admin.blood_test_cancelled', err, {
                        phone,
                        userId: details.userId,
                    });
                }),
            ),
        );
    } catch (err) {
        logAppError('admin.notify_blood_test_cancelled', err, { userId: details.userId });
    }
}

export interface BloodReportUploadDetails {
    userId: string;
    patientName: string;
    patientPhone: string | null;
    filename: string;
}

async function sendAdminBloodUploadWhatsApp(
    phone: string,
    details: BloodReportUploadDetails,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_BLOOD_UPLOAD_TEMPLATE_NAME,
        languageCode: ADMIN_BLOOD_UPLOAD_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'bloodTest',
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(details.filename, 'Blood report') },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: details.userId }],
            },
        ],
    });
}

async function sendAdminBloodUploadEmail(
    emails: string[],
    details: BloodReportUploadDetails,
): Promise<void> {
    if (emails.length === 0) return;

    const url = `${appBaseUrl()}/admin/ipds/by-user/${details.userId}`;
    const rows: Array<[string, string]> = [
        ['Patient', templateParam(details.patientName, 'Unknown patient')],
        ['Phone', templateParam(details.patientPhone)],
        ['File', templateParam(details.filename, 'Blood report')],
    ];
    const rowsHtml = rows
        .map(
            ([label, value]) =>
                `<tr><td style="padding:6px 12px 6px 0;color:#8a8a84;font-size:13px;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#111111;font-size:14px;">${escapeHtml(value)}</td></tr>`,
        )
        .join('');

    await sendEmail({
        to: emails,
        subject: `Blood report uploaded — ${details.patientName}`,
        text: rows.map(([label, value]) => `${label}: ${value}`).join('\n') + `\n\nOpen IPD: ${url}`,
        html: renderBrandedEmail({
            eyebrow: 'Admin alert',
            headline: 'Blood report uploaded',
            intro: 'A patient uploaded their blood report.',
            bodyHtml: `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;">${rowsHtml}</table>`,
            cta: { label: 'Open IPD', href: url },
        }),
        templateKey: 'admin_blood_report_uploaded',
        messageType: 'bloodTest',
        userId: details.userId,
        meta: {
            patientName: details.patientName,
            patientPhone: details.patientPhone,
            filename: details.filename,
        },
    });
}

/** Notify configured admins after a patient blood report is stored successfully. */
export async function notifyAdminsBloodReportUploaded(
    details: BloodReportUploadDetails,
): Promise<void> {
    try {
        const { emails, phones } = await loadAdminRecipients();
        if (emails.length === 0 && phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
            ...phones.map((phone) =>
                sendAdminBloodUploadWhatsApp(phone, details).catch((err) => {
                    logAppError('whatsapp.admin.blood_report_uploaded', err, {
                        phone,
                        userId: details.userId,
                    });
                }),
            ),
            sendAdminBloodUploadEmail(emails, details).catch((err) => {
                logAppError('email.admin.blood_report_uploaded', err, {
                    userId: details.userId,
                    emailCount: emails.length,
                });
            }),
        ]);
    } catch (err) {
        logAppError('admin.notify_blood_report_uploaded', err, { userId: details.userId });
    }
}

export interface OpsOrderNotificationDetails {
    orderId: string;
    uvOrderId: string;
    patientName: string;
    patientPhone: string | null;
    amount: number;
    currency?: string;
}

async function sendAdminOpsOrderWhatsApp(
    phone: string,
    details: OpsOrderNotificationDetails,
): Promise<void> {
    const amountLabel = `${details.currency === 'INR' || !details.currency ? '₹' : `${details.currency} `}${Math.round(details.amount).toLocaleString('en-IN')}`;

    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_OPS_ORDER_TEMPLATE_NAME,
        languageCode: ADMIN_OPS_ORDER_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'ops',
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(details.uvOrderId) },
                    { type: 'text', text: templateParam(amountLabel) },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: details.uvOrderId }],
            },
        ],
    });
}

async function sendAdminOpsOrderEmail(
    emails: string[],
    details: OpsOrderNotificationDetails,
): Promise<void> {
    if (emails.length === 0) return;

    const url = `${appBaseUrl()}/admin/ops?q=${encodeURIComponent(details.uvOrderId)}`;
    const amountLabel = `${details.currency === 'INR' || !details.currency ? '₹' : `${details.currency} `}${Math.round(details.amount).toLocaleString('en-IN')}`;
    const rows: Array<[string, string]> = [
        ['Patient', templateParam(details.patientName, 'Unknown patient')],
        ['Phone', templateParam(details.patientPhone)],
        ['Order', templateParam(details.uvOrderId)],
        ['Amount', templateParam(amountLabel)],
    ];
    const rowsHtml = rows
        .map(
            ([label, value]) =>
                `<tr><td style="padding:6px 12px 6px 0;color:#8a8a84;font-size:13px;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#111111;font-size:14px;">${escapeHtml(value)}</td></tr>`,
        )
        .join('');

    await sendEmail({
        to: emails,
        subject: `New Ops order — ${details.uvOrderId}`,
        text: rows.map(([label, value]) => `${label}: ${value}`).join('\n') + `\n\nOpen Ops: ${url}`,
        html: renderBrandedEmail({
            eyebrow: 'Admin alert',
            headline: 'New paid order in Ops',
            intro: 'A customer payment was confirmed and the order is ready for fulfilment.',
            bodyHtml: `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;">${rowsHtml}</table>`,
            cta: { label: 'Open Ops', href: url },
        }),
        templateKey: 'admin_new_ops_order',
        messageType: 'ops',
        orderId: details.orderId,
        meta: {
            patientName: details.patientName,
            uvOrderId: details.uvOrderId,
            amount: details.amount,
            currency: details.currency,
        },
    });
}

/**
 * Notify configured admins when a paid kit order enters the Ops panel
 * (Razorpay verify or admin "mark paid").
 */
export async function notifyAdminsNewOpsOrder(
    details: OpsOrderNotificationDetails,
): Promise<void> {
    try {
        const { emails, phones } = await loadAdminRecipients();
        if (emails.length === 0 && phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
            ...phones.map((phone) =>
                sendAdminOpsOrderWhatsApp(phone, details).catch((err) => {
                    logAppError('whatsapp.admin.ops_order', err, {
                        phone,
                        orderId: details.orderId,
                        uvOrderId: details.uvOrderId,
                    });
                }),
            ),
            sendAdminOpsOrderEmail(emails, details).catch((err) => {
                logAppError('email.admin.ops_order', err, {
                    orderId: details.orderId,
                    emailCount: emails.length,
                });
            }),
        ]);
    } catch (err) {
        logAppError('admin.notify_ops_order', err, { orderId: details.orderId });
    }
}

/**
 * Meta template: `admin_month1_ending_notification` (language: en)
 *
 * Body:
 *   Month 1 tracker ending soon.
 *
 *   Patient: {{1}}
 *   Phone: {{2}}
 *   Days left: {{3}}
 *   Ends on: {{4}}
 *   Patient ID: {{5}}
 *
 *   Tap below to open this patient's IPD.
 *
 * CTA button (URL):
 *   Label: "Open IPD"
 *   URL:   https://uveraa.com/admin/ipds/by-user/{{1}}
 *
 * API params:
 *   body {{1}}..{{5}} → patient name, phone, days left, end date, patient id
 *   button {{1}}      → user id
 */
const ADMIN_MONTH1_ENDING_TEMPLATE_NAME = 'admin_month1_ending_notification';
const ADMIN_MONTH1_ENDING_TEMPLATE_LANGUAGE = 'en';

export interface Month1EndingNotificationDetails {
    userId: string;
    patientName: string;
    patientPhone: string | null;
    /** Whole days remaining until Month 1 end date (e.g. 8 or 5). */
    daysLeft: number;
    /** Calendar end date of Month 1 (tracker day 30), e.g. "15 Aug 2026". */
    endsOn: string;
    patientId: string | null;
}

async function sendAdminMonth1EndingWhatsApp(
    phone: string,
    details: Month1EndingNotificationDetails,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName: ADMIN_MONTH1_ENDING_TEMPLATE_NAME,
        languageCode: ADMIN_MONTH1_ENDING_TEMPLATE_LANGUAGE,
        bypassAutomationPause: true,
        messageType: 'ipd',
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(String(details.daysLeft)) },
                    { type: 'text', text: templateParam(details.endsOn) },
                    { type: 'text', text: templateParam(details.patientId, '—') },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: details.userId }],
            },
        ],
    });
}

async function sendAdminMonth1EndingEmail(
    emails: string[],
    details: Month1EndingNotificationDetails,
): Promise<void> {
    if (emails.length === 0) return;

    const url = `${appBaseUrl()}/admin/ipds/by-user/${details.userId}`;
    const rows: Array<[string, string]> = [
        ['Patient', templateParam(details.patientName, 'Unknown patient')],
        ['Phone', templateParam(details.patientPhone)],
        ['Days left', templateParam(String(details.daysLeft))],
        ['Ends on', templateParam(details.endsOn)],
        ['Patient ID', templateParam(details.patientId, '—')],
    ];
    const rowsHtml = rows
        .map(
            ([label, value]) =>
                `<tr><td style="padding:6px 12px 6px 0;color:#8a8a84;font-size:13px;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#111111;font-size:14px;">${escapeHtml(value)}</td></tr>`,
        )
        .join('');

    await sendEmail({
        to: emails,
        subject: `Month 1 ending in ${details.daysLeft} day${details.daysLeft === 1 ? '' : 's'} — ${details.patientName}`,
        text: rows.map(([label, value]) => `${label}: ${value}`).join('\n') + `\n\nOpen IPD: ${url}`,
        html: renderBrandedEmail({
            eyebrow: 'Admin alert',
            headline: 'Month 1 tracker ending soon',
            intro: 'A patient is nearing the end of their first 30-day supplement cycle.',
            bodyHtml: `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;">${rowsHtml}</table>`,
            cta: { label: 'Open IPD', href: url },
        }),
        templateKey: 'admin_month1_ending',
        messageType: 'ipd',
        userId: details.userId,
        meta: {
            patientName: details.patientName,
            daysLeft: details.daysLeft,
            endsOn: details.endsOn,
            patientId: details.patientId,
        },
    });
}

/**
 * Notify configured admins when a user's Month 1 medicine tracker is about to end
 * (8-day and 5-day windows). Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsMonth1Ending(
    details: Month1EndingNotificationDetails,
): Promise<void> {
    try {
        const { emails, phones } = await loadAdminRecipients();
        if (emails.length === 0 && phones.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
            ...phones.map((phone) =>
                sendAdminMonth1EndingWhatsApp(phone, details).catch((err) => {
                    logAppError('whatsapp.admin.month1_ending', err, {
                        phone,
                        userId: details.userId,
                        daysLeft: details.daysLeft,
                    });
                }),
            ),
            sendAdminMonth1EndingEmail(emails, details).catch((err) => {
                logAppError('email.admin.month1_ending', err, {
                    userId: details.userId,
                    emailCount: emails.length,
                    daysLeft: details.daysLeft,
                });
            }),
        ]);
    } catch (err) {
        logAppError('admin.notify_month1_ending', err, { userId: details.userId });
    }
}

/* ------------------------------------------------------------------------------------------ */
/* Kit confirmed by the customer, and stack approved by the doctor.                             */
/* Both are moments where ops has something to do next, and neither was being announced.        */
/* ------------------------------------------------------------------------------------------ */

export const ADMIN_KIT_CONFIRMED_TEMPLATE = 'admin_kit_confirmation_notification';
export const ADMIN_STACK_APPROVED_TEMPLATE = 'admin_stack_approved_by_doctor';

export interface AdminOrderPersonDetails {
    userId: string;
    patientName: string | null;
    patientPhone: string | null;
    /** Human-readable order id (UV-ORD…), which is what ops searches by. */
    uvOrderId: string | null;
}

async function sendAdminOrderTemplate(
    phone: string,
    templateName: string,
    details: AdminOrderPersonDetails,
): Promise<void> {
    await sendWhatsAppTemplateMessage(phone, {
        templateName,
        bypassAutomationPause: true,
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: templateParam(details.patientName, 'Unknown patient') },
                    { type: 'text', text: templateParam(details.patientPhone) },
                    { type: 'text', text: templateParam(details.uvOrderId, 'not allocated yet') },
                ],
            },
        ],
    });
}

async function notifyAdminsOrderEvent(
    templateName: string,
    logKey: string,
    details: AdminOrderPersonDetails,
): Promise<void> {
    try {
        const { phones } = await loadAdminRecipients();
        if (phones.length === 0) return;
        await Promise.allSettled(
            phones.map((phone) =>
                sendAdminOrderTemplate(phone, templateName, details).catch((err) => {
                    logAppError(logKey, err, { phone, userId: details.userId });
                }),
            ),
        );
    } catch (err) {
        logAppError(logKey, err, { userId: details.userId });
    }
}

/** The customer has said yes to their kit: ops can pack and dispatch. */
export const notifyAdminsKitConfirmed = (details: AdminOrderPersonDetails) =>
    notifyAdminsOrderEvent(ADMIN_KIT_CONFIRMED_TEMPLATE, 'whatsapp.admin.kit_confirmed', details);

/** A doctor has approved the stack: an admin still has to release it to the customer. */
export const notifyAdminsStackApprovedByDoctor = (details: AdminOrderPersonDetails) =>
    notifyAdminsOrderEvent(ADMIN_STACK_APPROVED_TEMPLATE, 'whatsapp.admin.stack_approved', details);
