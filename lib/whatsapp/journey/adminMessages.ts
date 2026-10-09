import { prisma } from '@/lib/prisma/db';
import { sendEmail } from '@/lib/email/resend';
import { appBaseUrl, escapeHtml, renderBrandedEmail } from '@/lib/email/brandedLayout';
import { logAppError } from '@/lib/logging/appErrorLog';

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

async function loadAdminRecipients(): Promise<{ emails: string[] }> {
    const settings = await prisma.adminNotificationSettings.findUnique({
        where: { id: 'singleton' },
    });
    if (!settings) return { emails: [] };
    return {
        emails: asStringArray(settings.emails),
    };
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
 * Notify configured admin emails when a new IPD finishes generating.
 * Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsNewIpd(ipdId: string, patientName: string): Promise<void> {
    try {
        const { emails } = await loadAdminRecipients();
        if (emails.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        const name = patientName?.trim() || 'Unknown patient';

        await Promise.allSettled([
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
 * Notify configured admin emails when a user books a Thyrocare
 * home collection. Fire-and-forget safe — never throws to the caller.
 */
export async function notifyAdminsBloodTestScheduled(
    details: BloodTestBookingDetails,
): Promise<void> {
    try {
        const { emails } = await loadAdminRecipients();
        if (emails.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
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

export interface BloodReportUploadDetails {
    userId: string;
    patientName: string;
    patientPhone: string | null;
    filename: string;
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
        const { emails } = await loadAdminRecipients();
        if (emails.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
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
        const { emails } = await loadAdminRecipients();
        if (emails.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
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
        const { emails } = await loadAdminRecipients();
        if (emails.length === 0) {
            console.log('[admin-notify] no recipients configured — skipping');
            return;
        }

        await Promise.allSettled([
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
