import { prisma } from '@/lib/prisma/db';
import {
    lastAutomationEventAt,
} from '@/lib/whatsapp/journey/automationEvents';
import { sendT1, sendT2, sendRA, sendRB, sendRC } from '@/lib/whatsapp/journey/phase1Messages';
import { resolveConversationName } from '@/lib/whatsapp/journey/resolveName';

const HOURS = 60 * 60 * 1000;
const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:tick:phase1:${tag}]`, JSON.stringify(data ?? {}, null, 2));

function hoursAgo(date: Date): number {
    return (Date.now() - date.getTime()) / HOURS;
}

// TODO: all idempotency guards removed for testing — restore before going live

export async function runPhase1Triggers(): Promise<{ processed: number }> {
    const conversations = await prisma.whatsAppConversation.findMany({
        where: { phase: 1 },
        select: { id: true, waPhoneNumber: true, userId: true },
    });

    log('start', { conversationCount: conversations.length });

    for (const conversation of conversations) {
        log('evaluating', { conversationId: conversation.id, waPhoneNumber: conversation.waPhoneNumber });
        await runForConversation(conversation.id, conversation.waPhoneNumber, conversation.userId);
    }

    log('done', { processed: conversations.length });
    return { processed: conversations.length };
}

async function runForConversation(conversationId: string, waPhoneNumber: string, userId: string | null): Promise<void> {
    const name = await resolveConversationName(conversationId, waPhoneNumber);

    const t1SentAt = await lastAutomationEventAt(conversationId, 't1_sent');

    if (!t1SentAt) {
        log('firing_t1', { conversationId, waPhoneNumber, name });
        await sendT1(conversationId, waPhoneNumber, name);
        return;
    }

    const t1HoursAgo = hoursAgo(t1SentAt);

    log('firing_t2_fallback', { conversationId, t1HoursAgo });
    await sendT2(conversationId, waPhoneNumber, name);

    log('firing_ra', { conversationId, t1HoursAgo });
    await sendRA(conversationId, waPhoneNumber, name);

    const questionnaireStartedAt = await lastAutomationEventAt(conversationId, 'questionnaire_started');
    const questionnaireSubmittedAt = await lastAutomationEventAt(conversationId, 'questionnaire_submitted');

    if (questionnaireStartedAt && !questionnaireSubmittedAt) {
        log('firing_rb', { conversationId });
        await sendRB(conversationId, waPhoneNumber, name);
    }

    if (questionnaireSubmittedAt) {
        const hasBloodReport = userId
            ? Boolean(await prisma.bloodReport.findFirst({ where: { userId }, select: { id: true } }))
            : false;
        if (!hasBloodReport) {
            log('firing_rc', { conversationId });
            await sendRC(conversationId, waPhoneNumber, name);
        }
    }
}
