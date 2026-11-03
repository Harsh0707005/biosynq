/**
 * What the customer hears back after a blood report reaches us.
 *
 * The automated check already works out everything these messages need — whether the markers
 * are there, whether the name matches, how old the report is — so this turns that one verdict
 * into one message. Exactly one: a report can be stale AND short of markers AND under someone
 * else's name, and sending three WhatsApps about the same upload reads as a malfunction.
 *
 * Order of precedence, most blocking first:
 *   1. the name does not match        -> blood_report_name_mismatch   (we may have the wrong person)
 *   2. markers are missing            -> insufficient_blood_markers   (cannot build a stack at all)
 *   3. the report is over four months -> blood_work_4_months_older    (usable, but may be stale)
 *   4. nothing wrong                  -> blood_work_accepted
 *
 * blood_work_accepted is deliberately only for reports the customer uploaded themselves. When we
 * put a Thyrocare result in on their behalf they get blood_work_upload_thyrocare instead, which
 * says their report has arrived rather than thanking them for sending it.
 */
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { logAppError } from '@/lib/logging/appErrorLog';
import type { MarkerCheckResult } from '@/lib/blood-report/requiredMarkers';

export const BLOOD_WORK_ACCEPTED_TEMPLATE = 'blood_work_accepted';
export const BLOOD_WORK_STALE_TEMPLATE = 'blood_work_4_months_older';
export const BLOOD_WORK_NAME_MISMATCH_TEMPLATE = 'blood_report_name_mismatch';
export const BLOOD_WORK_MARKERS_MISSING_TEMPLATE = 'insufficient_blood_markers';
export const BLOOD_WORK_THYROCARE_TEMPLATE = 'blood_work_upload_thyrocare';

type TextParam = { type: 'text'; text: string };

async function sendOnce(
    userId: string,
    templateName: string,
    eventKey: string,
    buildParams: (firstName: string) => TextParam[],
): Promise<void> {
    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        const phone = user?.phoneNumber || user?.whatsappNumber;
        if (!phone) return;

        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
        // Keyed per report, so a second upload is told about even though the first already was.
        if (await hasAutomationEventFired(conversationId, eventKey)) return;

        const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName,
            bypassAutomationPause: true,
            components: [{ type: 'body', parameters: buildParams(firstName) }],
        });
        if (result.success) await recordAutomationEvent(conversationId, eventKey);
    } catch (err) {
        logAppError('whatsapp.blood_report_outcome', err, { userId, templateName });
    }
}

/**
 * The single message for a checked report the customer uploaded.
 *
 * Does nothing when the report could not be read at all (`markersRead` is 0 and nothing is
 * known): there is no useful thing to say, and the team picks those up by email.
 */
export async function notifyBloodReportChecked(input: {
    userId: string;
    reportId: string;
    check: MarkerCheckResult;
}): Promise<void> {
    const { userId, reportId, check } = input;
    const key = (suffix: string) => `blood_report_${suffix}:${reportId}`;

    if (check.nameMatch === 'mismatch') {
        const profileName = (
            await prisma.user.findUnique({ where: { id: userId }, select: { name: true } })
        )?.name;
        await sendOnce(userId, BLOOD_WORK_NAME_MISMATCH_TEMPLATE, key('name_mismatch'), (firstName) => [
            { type: 'text', text: firstName },
            { type: 'text', text: check.nameOnReport?.trim() || 'the name on the report' },
            { type: 'text', text: profileName?.trim() || firstName },
        ]);
        return;
    }

    if (!check.ok) {
        // An unreadable file is not the same as a report that is genuinely short of markers.
        if (check.markersRead === 0) return;
        await sendOnce(userId, BLOOD_WORK_MARKERS_MISSING_TEMPLATE, key('markers_missing'), (firstName) => [
            { type: 'text', text: firstName },
        ]);
        return;
    }

    if (check.stale) {
        await sendOnce(userId, BLOOD_WORK_STALE_TEMPLATE, key('stale'), (firstName) => [
            { type: 'text', text: firstName },
        ]);
        return;
    }

    await sendOnce(userId, BLOOD_WORK_ACCEPTED_TEMPLATE, key('accepted'), (firstName) => [
        { type: 'text', text: firstName },
    ]);
}

/** A Thyrocare result put in by the team, not something the customer sent us. */
export async function notifyThyrocareReportUploaded(input: {
    userId: string;
    reportId: string;
}): Promise<void> {
    await sendOnce(
        input.userId,
        BLOOD_WORK_THYROCARE_TEMPLATE,
        `blood_report_thyrocare:${input.reportId}`,
        (firstName) => [{ type: 'text', text: firstName }],
    );
}
