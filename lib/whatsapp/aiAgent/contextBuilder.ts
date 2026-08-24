/**
 * Builds LLM system prompt + user-scoped context for the WhatsApp AI support agent.
 * STRICT whitelist: only this conversation's user data. Never IPD, pricing, or clinical values.
 * Pre-release users (journey not yet RELEASED_TO_USER+) get zero user-specific data.
 */

import type { WhatsAppFaqRule } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import {
    deriveJourneyStatusForUser,
    isJourneyReleasedToUser,
    type JourneyStatus,
} from '@/lib/journey/userJourneyStatus';
import { getIstClock } from '@/lib/time/ist';

const MAX_RELATED_RULES = 6;
const MAX_HISTORY_MESSAGES = 6;
const MAX_ORDERS = 5;
const MAX_REPORTS = 5;

/** Canonical still-reviewing copy for pre-release WhatsApp users. */
export const PRE_RELEASE_STILL_REVIEWING_REPLY =
    "Our clinical team is still reviewing your report. Once it's approved and released, you'll receive a dashboard link and full access to your results.";

export type RuleContextSnippet = {
    key: string;
    category: string;
    replyText: string;
    quickReplyButtons: unknown;
    matched: boolean;
    keywordOverlapCount: number;
};

export type AgentBuiltContext = {
    systemPrompt: string;
    userPrompt: string;
    hasLinkedUser: boolean;
    userId: string | null;
    /**
     * False when a linked user exists but journey status is still pre-release
     * (before Release tab / RELEASED_TO_USER). True when released, or when no user is linked.
     */
    resultsReleased: boolean;
    journeyStatus: JourneyStatus | null;
};

const asStringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function countKeywordOverlap(rule: WhatsAppFaqRule, normalizedText: string): number {
    return asStringArray(rule.keywords).filter((kw) =>
        normalizedText.includes(kw.toLowerCase())
    ).length;
}

function isExcluded(rule: WhatsAppFaqRule, normalizedText: string): boolean {
    return asStringArray(rule.excludeKeywords).some((kw) =>
        normalizedText.includes(kw.toLowerCase())
    );
}

/**
 * Matched rule (if any) plus other active rules with partial keyword overlap, capped.
 */
export async function collectRelatedRules(
    userMessage: string,
    matchedRule: WhatsAppFaqRule | null
): Promise<RuleContextSnippet[]> {
    const normalizedText = userMessage.trim().toLowerCase();
    const activeRules = await prisma.whatsAppFaqRule.findMany({
        where: { isActive: true },
    });

    const scored: RuleContextSnippet[] = [];
    for (const rule of activeRules) {
        const isMatched = matchedRule?.id === rule.id;
        if (isExcluded(rule, normalizedText) && !isMatched) continue;
        const overlap = countKeywordOverlap(rule, normalizedText);
        if (!isMatched && overlap === 0) continue;
        scored.push({
            key: rule.key,
            category: rule.category,
            replyText: rule.replyText,
            quickReplyButtons: rule.quickReplyButtons,
            matched: isMatched,
            keywordOverlapCount: isMatched ? Math.max(overlap, 1) : overlap,
        });
    }

    scored.sort((a, b) => {
        if (a.matched !== b.matched) return a.matched ? -1 : 1;
        return b.keywordOverlapCount - a.keywordOverlapCount;
    });

    return scored.slice(0, MAX_RELATED_RULES);
}

function formatIsoDate(value: Date | null | undefined): string | null {
    if (!value) return null;
    return getIstClock(value).dateKey;
}

/**
 * Resolve journey status for the WhatsApp-linked user (same derivation as admin panels).
 * Used as the release gate before any user-scoped agent context is loaded.
 */
async function loadJourneyReleaseGate(userId: string): Promise<{
    exists: boolean;
    status: JourneyStatus;
    released: boolean;
} | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            hasCompletedQuiz: true,
            updatedAt: true,
            day1StartDate: true,
            orders: {
                select: { status: true, uvOrderId: true, createdAt: true },
            },
            bloodReports: {
                orderBy: { createdAt: 'desc' },
                select: {
                    status: true,
                    reportType: true,
                    fileUrl: true,
                    results: true,
                    textualExtract: true,
                    createdAt: true,
                    updatedAt: true,
                },
            },
            ipds: {
                orderBy: { version: 'desc' },
                take: 1,
                select: {
                    state: true,
                    clinicalEvaluation: true,
                    labs: true,
                    updatedAt: true,
                },
            },
        },
    });

    if (!user) return null;

    const status = deriveJourneyStatusForUser({
        hasCompletedQuiz: user.hasCompletedQuiz,
        updatedAt: user.updatedAt,
        day1StartDate: user.day1StartDate,
        orders: user.orders,
        bloodReports: user.bloodReports,
        ipd: user.ipds[0] ?? null,
    });

    return {
        exists: true,
        status,
        released: isJourneyReleasedToUser(status),
    };
}

async function loadUserScopedData(userId: string) {
    const [user, orders, bloodReports] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                day1StartDate: true,
                remindersEnabled: true,
                workoutTime: true,
                createdAt: true,
            },
        }),
        prisma.order.findMany({
            where: { userId },
            select: {
                status: true,
                uvOrderId: true,
                deliveryDate: true,
                createdAt: true,
                amount: true,
            },
            orderBy: { createdAt: 'desc' },
            take: MAX_ORDERS,
        }),
        prisma.bloodReport.findMany({
            where: { userId },
            select: {
                reportType: true,
                status: true,
                appointmentDate: true,
                requestedDate: true,
                completedAt: true,
                fileUrl: true,
                createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
            take: MAX_REPORTS,
        }),
    ]);

    if (!user) return null;

    return {
        id: user.id,
        name: user.name,
        day1StartDate: formatIsoDate(user.day1StartDate),
        remindersEnabled: user.remindersEnabled,
        workoutTime: user.workoutTime,
        accountCreatedAt: formatIsoDate(user.createdAt),
        orders: orders.map((o) => ({
            status: o.status,
            uvOrderId: o.uvOrderId,
            deliveryDate: formatIsoDate(o.deliveryDate),
            createdAt: formatIsoDate(o.createdAt),
            amount: o.amount,
        })),
        bloodReports: bloodReports.map((r) => ({
            reportType: r.reportType,
            status: r.status,
            appointmentDate: formatIsoDate(r.appointmentDate),
            requestedDate: r.requestedDate,
            completedAt: formatIsoDate(r.completedAt),
            hasFile: Boolean(r.fileUrl),
            createdAt: formatIsoDate(r.createdAt),
        })),
    };
}

async function loadConversationHistory(conversationId: string) {
    const rows = await prisma.whatsAppMessage.findMany({
        where: { conversationId },
        select: {
            id: true,
            direction: true,
            contentText: true,
            createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_HISTORY_MESSAGES,
    });

    return rows.reverse().map((m) => ({
        id: m.id,
        direction: m.direction,
        contentText: m.contentText,
        createdAt: m.createdAt.toISOString(),
    }));
}

function buildSystemPrompt(opts: {
    hasLinkedUser: boolean;
    resultsReleased: boolean;
}): string {
    const todayIst = getIstClock().dateKey;
    const base = [
        'You are Uveraa\'s WhatsApp customer-support assistant (brand: Uveraa / Biosync).',
        'Tone: warm, concise, helpful. Keep replies short (2–4 lines). Light emojis are OK when natural.',
        `Today's date in IST (Asia/Kolkata) is ${todayIst}. Format dates for users in a friendly way.`,
        '',
        'You answer END-USER support questions only. Never perform admin-panel actions.',
    ];

    if (opts.hasLinkedUser && !opts.resultsReleased) {
        return [
            ...base,
            '',
            'PRE-RELEASE MODE (clinical review in progress):',
            '- This WhatsApp number is linked to an account, but their report has NOT been released yet.',
            '- You have ZERO user-specific data: no blood reports, orders, day-1 date, reminders, or files.',
            '- Never invent, imply, or reveal that any personal data exists or is being withheld.',
            '- Actions set_day1 and send_report are forbidden — always set action:null and actionData:null.',
            '- For short greetings (hi/hello): reply briefly and warmly; ask how you can help.',
            `- For ANY question about their results, report, blood work, status, orders, dashboard, plan, day-1, or reminders: canAnswer:true and reply with (or a brief natural paraphrase of): "${PRE_RELEASE_STILL_REVIEWING_REPLY}"`,
            '- Keyword FAQ rules in context may still be used for general product questions unrelated to their personal results.',
            '- canAnswer:false only for unrelated requests you truly cannot help with.',
            '',
            'STRICT RULES:',
            '- Reply ONLY with valid JSON (no markdown fences):',
            '  {"canAnswer":boolean,"reply":string,"action":null,"actionData":null}',
            '- Never invent data. Only use the provided context.',
            '- Never discuss IPD, pricing rules, internal/admin data, or other users.',
            '- Stay consistent with admin-configured keyword rules in context — prefer their replyText when relevant.',
            '- When canAnswer:false, still put a short warm reply string (inbound handler may replace it).',
        ].join('\n');
    }

    return [
        ...base,
        'Capabilities you may fulfill via actions:',
        '1) Schedule questions — use bloodReports / orders context (appointmentDate, requestedDate, status).',
        '2) set_day1 — mark the user\'s Day-1 / reminder start date. Accept natural language ("today", "yesterday", dates);',
        '   output actionData.date as YYYY-MM-DD in IST. NEVER set a future date (must be <= today IST).',
        '3) send_report — send the user\'s latest blood report file when hasFile is true. Never interpret lab values.',
        '',
        'STRICT RULES:',
        '- Reply ONLY with valid JSON (no markdown fences):',
        '  {"canAnswer":boolean,"reply":string,"action":null|"set_day1"|"send_report","actionData":{"date"?:string}|null}',
        '- Never invent data. Only use the provided context.',
        '- Never discuss IPD, pricing rules, internal/admin data, or other users.',
        '- Never interpret or quote blood-test clinical values (you only know existence/status/dates/hasFile).',
        '- Stay consistent with admin-configured keyword rules in context — prefer their replyText when relevant.',
        '- For short greetings (hi/hello), reply briefly and ask how you can help.',
        '- If you lack data, the request is ambiguous, or you cannot fulfill it → canAnswer:false.',
        '- When canAnswer:false, still put a short warm reply string (inbound handler may replace it).',
        opts.hasLinkedUser
            ? '- A linked user profile is available in context; use only that user\'s data.'
            : '- No linked user account for this WhatsApp number — you cannot look up personal data (orders/schedules/reports/day-1). Set canAnswer:false for personal lookups.',
    ].join('\n');
}

export async function buildAgentContext(input: {
    conversationId: string;
    userMessage: string;
    matchedRule: WhatsAppFaqRule | null;
}): Promise<AgentBuiltContext> {
    const conversation = await prisma.whatsAppConversation.findUnique({
        where: { id: input.conversationId },
        select: { userId: true },
    });

    const userId = conversation?.userId ?? null;
    const releaseGate = userId ? await loadJourneyReleaseGate(userId) : null;
    const hasLinkedUser = Boolean(userId && releaseGate?.exists);
    // No linked user → treat as "released" vacuously (actions already blocked by missing userId).
    const resultsReleased = !hasLinkedUser || Boolean(releaseGate?.released);
    const journeyStatus = releaseGate?.status ?? null;

    const [relatedRules, history, userData] = await Promise.all([
        collectRelatedRules(input.userMessage, input.matchedRule),
        loadConversationHistory(input.conversationId),
        // Only load personal whitelist data after release; pre-release gets zero user payload.
        userId && resultsReleased ? loadUserScopedData(userId) : Promise.resolve(null),
    ]);

    const contextPayload = {
        todayIst: getIstClock().dateKey,
        hasLinkedUser,
        resultsReleased,
        // Intentionally omit raw userId / journeyStatus from the prompt surface.
        user:
            resultsReleased && userData
                ? {
                      name: userData.name,
                      day1StartDate: userData.day1StartDate,
                      remindersEnabled: userData.remindersEnabled,
                      workoutTime: userData.workoutTime,
                      accountCreatedAt: userData.accountCreatedAt,
                      orders: userData.orders,
                      bloodReports: userData.bloodReports,
                  }
                : null,
        keywordRules: relatedRules.map((r) => ({
            key: r.key,
            category: r.category,
            matched: r.matched,
            replyText: r.replyText,
            quickReplyButtons: r.quickReplyButtons,
        })),
        recentMessages: history,
    };

    const userPrompt = [
        'Context (JSON):',
        JSON.stringify(contextPayload),
        '',
        'User message:',
        input.userMessage,
        '',
        'Respond with the required JSON only.',
    ].join('\n');

    return {
        systemPrompt: buildSystemPrompt({ hasLinkedUser, resultsReleased }),
        userPrompt,
        hasLinkedUser,
        userId: hasLinkedUser ? userId : null,
        resultsReleased,
        journeyStatus,
    };
}
