import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { recordAutomationEvent, hasAutomationEventFired } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { getKitPaymentSummary } from '@/lib/pricing/kitPaymentSummary';
import {
    buildSmartCtaButtonComponents,
    buildScheduleBloodworkButtonComponents,
    buildScheduleBloodTestButtonComponent,
    buildStartQuestionnaireButtonComponent,
} from '@/lib/whatsapp/journey/funnelDestination';

// Anchors the 4h "still haven't started" nudge (questionnaire_blood_test1) in
// lib/whatsapp/journey/triggers/foundersFollowUp.ts.
const FOUNDERS_TEMPLATE_NAMES = ['founders_video', 'founders_image_new'];

// founders_image_new ships a single "Start Questionnaire" URL button at index 0, whose
// {{1}} must be a real one-time magic-link token — not free text an admin types into the
// generic button-URL-variable field. Resolve the recipient's conversation, mint the token,
// and splice/override the index-0 button component before send. The template's URL itself
// has no trailing slash before {{1}} (".../whatsapp-link{{1}}"), so the param value must
// supply the leading "/" to match the /api/auth/whatsapp-link/[token] route. founders_video
// has no URL button yet, so it's excluded here.
const FOUNDERS_MAGIC_LINK_BUTTON_TEMPLATE_NAMES = ['founders_image_new'];

// questionnaire_blood_test1 ships two dynamic URL buttons (index 0 "Start Questionnaire",
// index 1 "Schedule Your Blood Test) that both need a real magic-link token — same reason
// as above. This is normally sent by sendQuestionnaireBloodTest1Nudge (the automated 4h
// tick), but an admin can also broadcast it ad-hoc from this generic send UI, so it needs
// the same server-side override here.
const QUESTIONNAIRE_BLOOD_TEST1_TEMPLATE_NAME = 'questionnaire_blood_test1';

// schedule_bloodwork ships two dynamic URL buttons (index 0 "Schedule Blood Test", index 1
// "Upload Blood Test") — same magic-link override, but each button carries its own `to`
// value (smart_schedule / smart_upload) so the resolved blood-test destination lands on
// the matching tab. No dedicated automated sender exists for this template yet, so it's
// only ever sent ad-hoc from this admin UI.
const SCHEDULE_BLOODWORK_TEMPLATE_NAME = 'schedule_bloodwork';

// sequence_message2_bloodwork2 ("Know Test" / "Schedule Blood Test") and
// sequence_message3_pending_bloodwork ("Want to Know More" / "Book the Blood Work") each
// ship one dynamic URL button at index 1, with their sibling QUICK_REPLY button at index 0
// needing no component. Normally sent by sendT3 / sendRC (the automated triggers), but
// ad-hoc admin sends need the same override.
const SINGLE_SCHEDULE_BUTTON_TEMPLATE_NAMES = ['sequence_message2_bloodwork2', 'sequence_message3_pending_bloodwork'];

// payment_template_detailed's body carries {{1}} = payable amount in ₹ and {{2}} = number of
// supplements in the kit, plus a dynamic URL button (index 0 "Complete Payment"). All three
// are derived here from the recipient's IPD — the amount/count come from getKitPaymentSummary
// so they match what the dashboard's "Review & Pay" modal shows with every optional add-on
// selected, and the button token carries `?to=checkout` to open that modal directly. The
// admin UI deliberately sends no components for this template.
const PAYMENT_TEMPLATE_DETAILED_NAME = 'payment_template_detailed';

// user_month2_ready — admin-only Month 2 renewal invite. Body {{1}} = first name; URL button
// opens Month 2 Review & Pay via magic link `?to=month2`. Not automated.
const USER_MONTH2_READY_TEMPLATE_NAME = 'user_month2_ready';

// user_mark_day1 — admin-only "start Day 1" nudge. Body {{1}} = first name; URL button
// logs the user in and opens the kit tracker (`?to=day1`). Not automated.
const USER_MARK_DAY1_TEMPLATE_NAME = 'user_mark_day1';

// user_month1_complete — automated on tracker day 30. Same shape as user_mark_day1:
// body {{1}} = first name, URL button logs in and opens the tracker (`?to=day1`).
const USER_MONTH1_COMPLETE_TEMPLATE_NAME = 'user_month1_complete';

// day_tracker_confirmation_marked — admin-only confirm for users who marked Day 1.
// Body {{1}} = first name, {{2}} = current cycle day from User.day1StartDate.
const DAY_TRACKER_CONFIRMATION_MARKED_TEMPLATE_NAME = 'day_tracker_confirmation_marked';

// day_tracker_confirmation_not_marked — admin-only confirm for users who have not marked
// Day 1. Body {{1}} = first name, {{2}} = assumed cycle day (started day after delivery).
const DAY_TRACKER_CONFIRMATION_NOT_MARKED_TEMPLATE_NAME = 'day_tracker_confirmation_not_marked';

// user_reminder_activate_optin — admin-only kit-delivered reminder opt-in. Body {{1}} =
// first name; static quick replies "Yes, Activate" / "No, Thanks" (handled in inbound).
const USER_REMINDER_ACTIVATE_OPTIN_TEMPLATE_NAME = 'user_reminder_activate_optin';

// sequence_message3_pending_questionnaire ships one dynamic URL button (index 0 "Get me
// started") running the generic smart waterfall (`?to=smart`) — logs the recipient in and
// resumes wherever they actually are, not just the questionnaire. Normally sent by sendRB
// (the automated repeat-nudge trigger), but ad-hoc admin sends need the same override.
const START_QUESTIONNAIRE_BUTTON_TEMPLATE_NAME = 'sequence_message3_pending_questionnaire';

type TemplateComponent = {
    type: 'body' | 'header' | 'button';
    sub_type?: 'url' | 'quick_reply';
    index?: string;
    parameters: Array<{ type: string; [key: string]: unknown }>;
};

async function withFoundersMagicLinkButton(
    to: string,
    existingComponents: unknown
): Promise<{ conversationId: string; components: TemplateComponent[] }> {
    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(to);
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    const base = Array.isArray(existingComponents)
        ? (existingComponents as TemplateComponent[]).filter(
              (c) => !(c?.type === 'button' && (c?.index ?? '0') === '0')
          )
        : [];

    const components: TemplateComponent[] = [
        ...base,
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: `/${token}` }] },
    ];

    return { conversationId, components };
}

async function withQuestionnaireBloodTestButtons(
    to: string,
    existingComponents: unknown
): Promise<{ conversationId: string; components: TemplateComponent[] }> {
    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(to);
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    const base = Array.isArray(existingComponents)
        ? (existingComponents as TemplateComponent[]).filter((c) => c?.type !== 'button')
        : [];

    return { conversationId, components: [...base, ...buildSmartCtaButtonComponents(token)] };
}

async function withScheduleBloodworkButtons(
    to: string,
    existingComponents: unknown
): Promise<{ conversationId: string; components: TemplateComponent[] }> {
    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(to);
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    const base = Array.isArray(existingComponents)
        ? (existingComponents as TemplateComponent[]).filter((c) => c?.type !== 'button')
        : [];

    return { conversationId, components: [...base, ...buildScheduleBloodworkButtonComponents(token)] };
}

async function withSingleScheduleButton(
    to: string,
    existingComponents: unknown
): Promise<{ conversationId: string; components: TemplateComponent[] }> {
    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(to);
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    const base = Array.isArray(existingComponents)
        ? (existingComponents as TemplateComponent[]).filter(
              (c) => !(c?.type === 'button' && (c?.index ?? '0') === '1')
          )
        : [];

    return { conversationId, components: [...base, ...buildScheduleBloodTestButtonComponent(token)] };
}

async function withStartQuestionnaireButton(
    to: string,
    existingComponents: unknown
): Promise<{ conversationId: string; components: TemplateComponent[] }> {
    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(to);
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    const base = Array.isArray(existingComponents)
        ? (existingComponents as TemplateComponent[]).filter(
              (c) => !(c?.type === 'button' && (c?.index ?? '0') === '0')
          )
        : [];

    return { conversationId, components: [...base, ...buildStartQuestionnaireButtonComponent(token)] };
}

async function withPaymentDetailedComponents(
    to: string
): Promise<{ conversationId: string; components?: TemplateComponent[]; error?: string }> {
    const { id: conversationId, waPhoneNumber, userId } = await getOrCreateConversationByPhone(to);
    if (!userId) {
        return { conversationId, error: 'No Uveraa account is linked to this number' };
    }

    const summary = await getKitPaymentSummary(userId);
    if (!summary) {
        return { conversationId, error: 'This user has no approved plan with a payable amount yet' };
    }

    const token = await generateMagicLink(waPhoneNumber, conversationId);

    return {
        conversationId,
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: summary.amount.toLocaleString('en-IN') },
                    { type: 'text', text: String(summary.supplementCount) },
                ],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: `${token}?to=checkout` }],
            },
        ],
    };
}

async function withMonth2ReadyComponents(
    to: string
): Promise<{ conversationId: string; components?: TemplateComponent[]; error?: string }> {
    const { id: conversationId, waPhoneNumber, userId } = await getOrCreateConversationByPhone(to);
    if (!userId) {
        return { conversationId, error: 'No Uveraa account is linked to this number' };
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
    });
    const firstName = ((user?.name ?? 'there').split(/\s+/)[0] || 'there').trim();
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    return {
        conversationId,
        components: [
            {
                type: 'body',
                parameters: [{ type: 'text', text: firstName }],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: `${token}?to=month2` }],
            },
        ],
    };
}

async function withMarkDay1Components(
    to: string
): Promise<{ conversationId: string; components?: TemplateComponent[]; error?: string }> {
    const { id: conversationId, waPhoneNumber, userId } = await getOrCreateConversationByPhone(to);
    if (!userId) {
        return { conversationId, error: 'No Uveraa account is linked to this number' };
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
    });
    const firstName = ((user?.name ?? 'there').split(/\s+/)[0] || 'there').trim();
    const token = await generateMagicLink(waPhoneNumber, conversationId);

    return {
        conversationId,
        components: [
            {
                type: 'body',
                parameters: [{ type: 'text', text: firstName }],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: `${token}?to=day1` }],
            },
        ],
    };
}

function startOfLocalDay(d: Date): Date {
    const out = new Date(d);
    out.setHours(0, 0, 0, 0);
    return out;
}

/** Matches dashboard tracker: day 1 on start date, then (diff % 30) + 1. */
function cycleDayFromStart(startDate: Date, now: Date = new Date()): number {
    const start = startOfLocalDay(startDate);
    const today = startOfLocalDay(now);
    const diffDays = Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return 1;
    return (diffDays % 30) + 1;
}

function firstNameFromUser(name: string | null | undefined): string {
    return ((name ?? 'there').split(/\s+/)[0] || 'there').trim();
}

async function withDayTrackerConfirmationMarkedComponents(
    to: string
): Promise<{ conversationId: string; components?: TemplateComponent[]; error?: string }> {
    const { id: conversationId, userId } = await getOrCreateConversationByPhone(to);
    if (!userId) {
        return { conversationId, error: 'No Uveraa account is linked to this number' };
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, day1StartDate: true },
    });
    if (!user?.day1StartDate) {
        return {
            conversationId,
            error: 'This user has not marked Day 1 yet — use day_tracker_confirmation_not_marked',
        };
    }

    return {
        conversationId,
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: firstNameFromUser(user.name) },
                    { type: 'text', text: String(cycleDayFromStart(user.day1StartDate)) },
                ],
            },
        ],
    };
}

async function withDayTrackerConfirmationNotMarkedComponents(
    to: string
): Promise<{ conversationId: string; components?: TemplateComponent[]; error?: string }> {
    const { id: conversationId, userId } = await getOrCreateConversationByPhone(to);
    if (!userId) {
        return { conversationId, error: 'No Uveraa account is linked to this number' };
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, day1StartDate: true },
    });
    if (user?.day1StartDate) {
        return {
            conversationId,
            error: 'This user already marked Day 1 — use day_tracker_confirmation_marked',
        };
    }

    const deliveredOrder = await prisma.order.findFirst({
        where: {
            userId,
            status: { in: ['DELIVERED', 'delivered'] },
        },
        orderBy: [{ deliveryDate: 'desc' }, { updatedAt: 'desc' }],
        select: { deliveryDate: true, updatedAt: true },
    });
    if (!deliveredOrder) {
        return { conversationId, error: 'This user has no delivered kit to assume a start day from' };
    }

    // Template copy: assume they started the day after kit delivery.
    const assumedDay1 = startOfLocalDay(deliveredOrder.deliveryDate ?? deliveredOrder.updatedAt);
    assumedDay1.setDate(assumedDay1.getDate() + 1);

    return {
        conversationId,
        components: [
            {
                type: 'body',
                parameters: [
                    { type: 'text', text: firstNameFromUser(user?.name) },
                    { type: 'text', text: String(cycleDayFromStart(assumedDay1)) },
                ],
            },
        ],
    };
}

async function withReminderActivateOptInComponents(
    to: string
): Promise<{ conversationId: string; components?: TemplateComponent[]; error?: string }> {
    const { id: conversationId, userId } = await getOrCreateConversationByPhone(to);
    if (!userId) {
        return { conversationId, error: 'No Uveraa account is linked to this number' };
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
    });

    return {
        conversationId,
        components: [
            {
                type: 'body',
                parameters: [{ type: 'text', text: firstNameFromUser(user?.name) }],
            },
        ],
    };
}

function formatSendError(err: unknown): string {
    if (err == null) return 'unknown';
    if (typeof err === 'string') return err;
    try {
        return JSON.stringify(err);
    } catch {
        return String(err);
    }
}

function parseRecipients(body: { to?: unknown }): string[] {
    const raw = body?.to;
    if (Array.isArray(raw)) {
        const list = raw.map((x) => String(x ?? '').trim()).filter(Boolean);
        return [...new Set(list)];
    }
    const single = String(raw ?? '').trim();
    return single ? [single] : [];
}

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const templateName = String(body?.templateName ?? '').trim();
    const languageCode = String(body?.languageCode ?? 'en_US').trim() || 'en_US';

    if (!templateName) {
        return NextResponse.json({ error: 'Template name is required' }, { status: 400 });
    }

    // perRecipient mode: [{to, components?}] — each recipient gets their own component values
    type PerRecipientItem = { to: string; components?: unknown };
    const perRecipient: PerRecipientItem[] | null = Array.isArray(body?.perRecipient)
        ? (body.perRecipient as PerRecipientItem[])
        : null;

    // Build send list: either perRecipient array or classic to + shared components
    type SendItem = { to: string; components: unknown };
    let sendList: SendItem[];

    if (perRecipient && perRecipient.length > 0) {
        sendList = perRecipient
            .map((r) => ({ to: String(r.to ?? '').trim(), components: r.components ?? undefined }))
            .filter((r) => r.to);
    } else {
        const recipients = parseRecipients(body);
        const components = Array.isArray(body?.components) ? body.components : undefined;
        if (!recipients.length) {
            return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
        }
        sendList = recipients.map((to) => ({ to, components }));
    }

    if (!sendList.length) {
        return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
    }

    type SendRow = { to: string; success: boolean; messageId?: string; error?: string; conversationId?: string };
    const results: SendRow[] = [];

    const needsMagicLinkButton = FOUNDERS_MAGIC_LINK_BUTTON_TEMPLATE_NAMES.includes(templateName);
    const needsSmartCtaButtons = templateName === QUESTIONNAIRE_BLOOD_TEST1_TEMPLATE_NAME;
    const needsScheduleBloodworkButtons = templateName === SCHEDULE_BLOODWORK_TEMPLATE_NAME;
    const needsSingleScheduleButton = SINGLE_SCHEDULE_BUTTON_TEMPLATE_NAMES.includes(templateName);
    const needsStartQuestionnaireButton = templateName === START_QUESTIONNAIRE_BUTTON_TEMPLATE_NAME;
    const needsPaymentDetailedComponents = templateName === PAYMENT_TEMPLATE_DETAILED_NAME;
    const needsMonth2ReadyComponents = templateName === USER_MONTH2_READY_TEMPLATE_NAME;
    const needsMarkDay1Components =
        templateName === USER_MARK_DAY1_TEMPLATE_NAME ||
        templateName === USER_MONTH1_COMPLETE_TEMPLATE_NAME;
    const needsDayTrackerMarkedComponents = templateName === DAY_TRACKER_CONFIRMATION_MARKED_TEMPLATE_NAME;
    const needsDayTrackerNotMarkedComponents =
        templateName === DAY_TRACKER_CONFIRMATION_NOT_MARKED_TEMPLATE_NAME;
    const needsReminderActivateOptInComponents =
        templateName === USER_REMINDER_ACTIVATE_OPTIN_TEMPLATE_NAME;

    for (const item of sendList) {
        let components = Array.isArray(item.components) ? item.components : undefined;
        let conversationId: string | undefined;

        if (needsMagicLinkButton) {
            const built = await withFoundersMagicLinkButton(item.to, item.components);
            conversationId = built.conversationId;
            components = built.components;
        } else if (needsSmartCtaButtons) {
            const built = await withQuestionnaireBloodTestButtons(item.to, item.components);
            conversationId = built.conversationId;
            components = built.components;
        } else if (needsScheduleBloodworkButtons) {
            const built = await withScheduleBloodworkButtons(item.to, item.components);
            conversationId = built.conversationId;
            components = built.components;
        } else if (needsSingleScheduleButton) {
            const built = await withSingleScheduleButton(item.to, item.components);
            conversationId = built.conversationId;
            components = built.components;
        } else if (needsStartQuestionnaireButton) {
            const built = await withStartQuestionnaireButton(item.to, item.components);
            conversationId = built.conversationId;
            components = built.components;
        } else if (needsPaymentDetailedComponents) {
            const built = await withPaymentDetailedComponents(item.to);
            conversationId = built.conversationId;
            if (!built.components) {
                results.push({ to: item.to, success: false, error: built.error, conversationId });
                continue;
            }
            components = built.components;
        } else if (needsMonth2ReadyComponents) {
            const built = await withMonth2ReadyComponents(item.to);
            conversationId = built.conversationId;
            if (!built.components) {
                results.push({ to: item.to, success: false, error: built.error, conversationId });
                continue;
            }
            components = built.components;
        } else if (needsMarkDay1Components) {
            const built = await withMarkDay1Components(item.to);
            conversationId = built.conversationId;
            if (!built.components) {
                results.push({ to: item.to, success: false, error: built.error, conversationId });
                continue;
            }
            components = built.components;
        } else if (needsDayTrackerMarkedComponents) {
            const built = await withDayTrackerConfirmationMarkedComponents(item.to);
            conversationId = built.conversationId;
            if (!built.components) {
                results.push({ to: item.to, success: false, error: built.error, conversationId });
                continue;
            }
            components = built.components;
        } else if (needsDayTrackerNotMarkedComponents) {
            const built = await withDayTrackerConfirmationNotMarkedComponents(item.to);
            conversationId = built.conversationId;
            if (!built.components) {
                results.push({ to: item.to, success: false, error: built.error, conversationId });
                continue;
            }
            components = built.components;
        } else if (needsReminderActivateOptInComponents) {
            const built = await withReminderActivateOptInComponents(item.to);
            conversationId = built.conversationId;
            if (!built.components) {
                results.push({ to: item.to, success: false, error: built.error, conversationId });
                continue;
            }
            components = built.components;
        }

        const result = await sendWhatsAppTemplateMessage(item.to, {
            templateName,
            languageCode,
            components,
            bypassAutomationPause: true,
        });
        results.push({
            to: item.to,
            success: result.success,
            messageId: result.messageId,
            error: result.success ? undefined : formatSendError(result.error),
            conversationId,
        });
    }

    const ok = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    if (FOUNDERS_TEMPLATE_NAMES.includes(templateName) && ok.length > 0) {
        Promise.allSettled(
            ok.map(async (r) => {
                const conversationId = r.conversationId ?? (await getOrCreateConversationByPhone(r.to)).id;
                await recordAutomationEvent(conversationId, 'founders_template_sent');
            }),
        ).catch((err) => console.error('[send-template] failed to mark founders_template_sent:', err));
    }

    if (needsSmartCtaButtons && ok.length > 0) {
        Promise.allSettled(
            ok.map(async (r) => {
                const conversationId = r.conversationId ?? (await getOrCreateConversationByPhone(r.to)).id;
                // Avoid a duplicate 4h auto-nudge later if this was an ad-hoc admin broadcast.
                if (!(await hasAutomationEventFired(conversationId, 'questionnaire_blood_test1_sent'))) {
                    await recordAutomationEvent(conversationId, 'questionnaire_blood_test1_sent');
                }
            }),
        ).catch((err) => console.error('[send-template] failed to mark questionnaire_blood_test1_sent:', err));
    }

    if (failed.length === results.length) {
        return NextResponse.json(
            {
                error: 'Failed to send WhatsApp template',
                detail: failed.map((f) => `${f.to}: ${f.error || 'unknown'}`).join('; '),
                results,
            },
            { status: 500 }
        );
    }

    return NextResponse.json({
        success: true,
        messageId: ok[0]?.messageId,
        results,
    });
}
