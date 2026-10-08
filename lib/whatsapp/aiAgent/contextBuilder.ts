/**
 * Builds LLM system prompt + user-scoped context for the WhatsApp AI support agent.
 *
 * The agent is CONVERSATION-ONLY: it reads and explains, it never performs an operation.
 *
 * Data policy:
 *  - Curated brand/journey knowledge (knowledge.ts) is injected on EVERY turn, never
 *    keyword-gated — a typo must not be able to strip the agent's grounding.
 *  - Pre-release users (journey not yet RELEASED_TO_USER+) get ZERO user-specific data.
 *  - Post-release users: their own account, plan, price and released report are theirs,
 *    and the agent may discuss them. Never another user's data, never internal machinery.
 */

import type { WhatsAppFaqRule } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import {
    deriveJourneyStatusForUser,
    type JourneyStatus,
} from '@/lib/journey/userJourneyStatus';
import { AUTOMATION_REGISTRY } from '@/lib/whatsapp/journey/automationRegistry';
import { loadAccountSnapshot, type SendableFile } from '@/lib/whatsapp/aiAgent/accountStatus';
import { getIstClock } from '@/lib/time/ist';
import {
    ACCOUNT_STATUS_KEY,
    COMMUNICATION_RULES,
    FAQ_RULE_KEY_PREFIX,
    PERSONAL_CONTEXT_KEY,
    renderKnowledgeBase,
} from '@/lib/whatsapp/aiAgent/knowledge';

const MAX_RELATED_RULES = 6;
const MAX_HISTORY_MESSAGES = 40;
const MAX_HISTORY_MESSAGE_CHARS = 700;
const MAX_ORDERS = 5;
const MAX_REPORTS = 5;
const MAX_REPORT_SECTIONS = 12;
const MAX_ADHERENCE_DAYS = 45;
const MAX_SECTION_CHARS = 600;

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
    resultsReleased: boolean;
    journeyStatus: JourneyStatus | null;
    /** Grounding keys that are legitimately citable this turn (FAQ rules in context). */
    availableFaqKeys: string[];
    /** Their progress was loaded, so "user.status" is citable. */
    statusAvailable: boolean;
    /** Files the agent may send this turn. It can only ask for a key on this list. */
    availableFiles: SendableFile[];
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

function asRecord(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return value as Record<string, unknown>;
}

function num(value: unknown): number | null {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/**
 * Strip dosage numbers from stack copy. Rulebook G5 bans mg/mcg/IU/CFU values in chat —
 * the agent may name what someone is taking and why, never the quantity.
 */
function stripDosage(text: string): string {
    return text
        .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ug|iu|cfu|g|ml)\b/gi, 'the prescribed amount')
        .trim();
}

async function loadJourneyStatus(userId: string): Promise<{
    exists: boolean;
    status: JourneyStatus;
} | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            hasCompletedQuiz: true,
            updatedAt: true,
            day1StartDate: true,
            orders: { select: { status: true, uvOrderId: true, createdAt: true } },
            bloodReports: {
                orderBy: { createdAt: 'desc' },
                select: { status: true, reportType: true, createdAt: true, updatedAt: true },
            },
            ipds: {
                orderBy: { version: 'desc' },
                take: 1,
                select: { state: true, clinicalEvaluation: true, updatedAt: true },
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

    return { exists: true, status };
}

/** Their approved supplement stack — names and rationale only, never doses. */
function extractStack(clinicalEvaluation: unknown): Array<{ name: string; rationale: string | null }> {
    const stack = asRecord(asRecord(clinicalEvaluation).stack);
    const rows = [
        ...(Array.isArray(stack.mandatory) ? stack.mandatory : []),
        ...(Array.isArray(stack.optional) ? stack.optional : []),
    ];
    return rows.slice(0, 20).map((raw) => {
        const item = asRecord(raw);
        const name = String(item.name ?? item.displayName ?? item.skuCode ?? '').trim();
        const rationale = item.rationale != null ? stripDosage(String(item.rationale)) : null;
        return { name, rationale };
    }).filter((r) => r.name.length > 0);
}

/** Their released report — the doctor-approved content already on their dashboard. */
function extractReportSections(nutrientPlan: unknown): Array<{ title: string; body: string }> {
    const sections = asRecord(asRecord(nutrientPlan).userReport).sections;
    if (!Array.isArray(sections)) return [];
    return sections.slice(0, MAX_REPORT_SECTIONS).map((raw) => {
        const s = asRecord(raw);
        const title = String(s.title ?? s.heading ?? '').trim();
        const bodyRaw = s.body ?? s.content ?? s.text ?? '';
        const body = stripDosage(String(bodyRaw).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
        return { title, body: body.slice(0, MAX_SECTION_CHARS) };
    }).filter((s) => s.title || s.body);
}

/**
 * A day counts as fully taken when it was finalized with nothing marked missed. Days still
 * pending are reported separately rather than being counted either way.
 */
function summariseAdherence(
    rows: Array<{ dateKey: string; status: string; scheduledKeys: unknown; missedKeys: unknown }>
) {
    const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    let daysAllTaken = 0;
    let daysWithMisses = 0;
    let daysPending = 0;
    const recent: Array<{ date: string; allTaken: boolean; missed: string[] }> = [];

    for (const row of rows) {
        const missed = asList(row.missedKeys);
        if (row.status !== 'finalized') {
            daysPending += 1;
        } else if (missed.length === 0) {
            daysAllTaken += 1;
        } else {
            daysWithMisses += 1;
        }
        if (recent.length < 14) {
            recent.push({ date: row.dateKey, allTaken: row.status === 'finalized' && missed.length === 0, missed });
        }
    }

    return {
        daysTracked: rows.length,
        daysAllTaken,
        daysWithMisses,
        daysPending,
        recentDays: recent,
    };
}

async function loadUserScopedData(userId: string) {
    const [user, orders, bloodReports, latestIpd, healthReport, adherenceRows] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                day1StartDate: true,
                remindersEnabled: true,
                whatsappRemindersEnabled: true,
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
                originalAmount: true,
                discountAmount: true,
                trackingNumber: true,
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
        prisma.iPD.findFirst({
            where: { userId },
            orderBy: { version: 'desc' },
            select: { bodyScores: true, clinicalEvaluation: true, pricing: true },
        }),
        prisma.healthReport.findFirst({
            where: { userId, reportType: 'final' },
            orderBy: { createdAt: 'desc' },
            select: { overallScore: true, deficiencies: true, nutrientPlan: true },
        }),
        // Their own tracker history. "How many days have I marked taken?" is a fair question
        // about their own account, and without this the agent could only hand it off.
        prisma.dailyAdherence.findMany({
            where: { userId },
            orderBy: { dateKey: 'desc' },
            take: MAX_ADHERENCE_DAYS,
            select: { dateKey: true, status: true, scheduledKeys: true, missedKeys: true },
        }),
    ]);

    if (!user) return null;

    const bodyScores = asRecord(latestIpd?.bodyScores);
    const pricing = asRecord(latestIpd?.pricing);

    return {
        id: user.id,
        name: user.name,
        day1StartDate: formatIsoDate(user.day1StartDate),
        // Dashboard switch is the effective gate (see medicineReminders/tick.ts).
        remindersEnabled: user.whatsappRemindersEnabled !== false,
        workoutTime: user.workoutTime,
        accountCreatedAt: formatIsoDate(user.createdAt),
        orders: orders.map((o) => ({
            status: o.status,
            uvOrderId: o.uvOrderId,
            deliveryDate: formatIsoDate(o.deliveryDate),
            createdAt: formatIsoDate(o.createdAt),
            amountInr: o.amount,
            originalAmountInr: o.originalAmount,
            discountInr: o.discountAmount,
            hasTracking: Boolean(o.trackingNumber),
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
        // Their own released plan — see the "relay, don't practise" rule in the prompt.
        planPriceInr: num(pricing.finalMRP) ?? num(pricing.price),
        bodyScore: healthReport?.overallScore ?? num(bodyScores.overallScore),
        domainScores: Object.fromEntries(
            Object.entries(bodyScores).filter(([k, v]) => k !== 'overallScore' && typeof v === 'number')
        ),
        deficiencies: Array.isArray(healthReport?.deficiencies)
            ? healthReport.deficiencies.slice(0, 20)
            : [],
        stack: extractStack(latestIpd?.clinicalEvaluation),
        reportSections: extractReportSections(healthReport?.nutrientPlan),
        adherence: summariseAdherence(adherenceRows),
    };
}

const TEMPLATE_NOTES: Map<string, string> = new Map(
    AUTOMATION_REGISTRY.filter((a) => a.template).map((a) => [a.template as string, `${a.name}: ${a.trigger}`]),
);

const istStamp = (d: Date): string =>
    d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });

/**
 * The chat as a transcript, oldest first. This is what lets "yes", "the reports too" or "why?"
 * mean something: the customer is always answering the last thing we said. Automated template
 * messages carry no text of their own, so they are described by what they are, and a button tap is
 * marked as one rather than looking like the customer typed it.
 */
export async function loadConversationTranscript(
    conversationId: string,
    currentMessage: string,
): Promise<string> {
    const rows = await prisma.whatsAppMessage.findMany({
        where: { conversationId },
        select: {
            direction: true,
            messageType: true,
            templateName: true,
            contentText: true,
            source: true,
            createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_HISTORY_MESSAGES + 1,
    });

    // The message being answered is already stored. It goes in separately, so drop it here.
    const newest = rows[0];
    if (newest?.direction === 'INBOUND' && (newest.contentText ?? '').trim() === currentMessage.trim()) {
        rows.shift();
    }

    const lines = rows
        .slice(0, MAX_HISTORY_MESSAGES)
        .reverse()
        .map((m) => {
            const when = istStamp(m.createdAt);
            if (m.direction === 'INBOUND') {
                const text = (m.contentText ?? '').trim() || `[${m.messageType}]`;
                const tap = m.messageType === 'interactive' ? 'Customer tapped a button: ' : 'Customer: ';
                return `[${when}] ${tap}${text.slice(0, MAX_HISTORY_MESSAGE_CHARS)}`;
            }
            if (m.messageType === 'template' && !(m.contentText ?? '').trim()) {
                const note = m.templateName ? TEMPLATE_NOTES.get(m.templateName) : null;
                return `[${when}] Uveraa (automated message, ${m.templateName ?? 'template'}${note ? `. ${note}` : ''})`;
            }
            const who = m.source === 'ADMIN_CHAT' ? 'Uveraa team member' : 'Uveraa';
            const text = (m.contentText ?? '').trim() || `[${m.messageType}]`;
            return `[${when}] ${who}: ${text.slice(0, MAX_HISTORY_MESSAGE_CHARS)}`;
        });

    return lines.length > 0 ? lines.join('\n') : '(no earlier messages)';
}

/** Exported so the agent test harness can exercise the real prompt. */
export function buildSystemPrompt(opts: {
    hasLinkedUser: boolean;
    resultsReleased: boolean;
    /** Files the agent may send this turn. */
    files?: SendableFile[];
}): string {
    const files = opts.files ?? [];
    const todayIst = getIstClock().dateKey;

    const identity = [
        "You are on Uveraa's WhatsApp, talking to a customer.",
        `Today's date in IST (Asia/Kolkata) is ${todayIst}.`,
        '',
        'HOW TO WRITE. This matters as much as being correct.',
        'You are a person on the team, not a bot. Sound like one.',
        '- Short. Two or three lines is usually plenty. Never a wall of text.',
        '- Break it up. One thought per line, not a long flowing paragraph.',
        '- Plain words. Say "costs" not "is priced at", "we test your blood" not "we conduct',
        '  blood analysis". Contractions are good.',
        '- No semicolons. Use a full stop and start a new sentence.',
        '- No dashes of any kind for punctuation. No em dash, no en dash, no hyphen joining two',
        '  words. Write "30 day kit", "blood test", "clinical grade", "one time".',
        '- At most one emoji in a message, and usually none. Never one per line.',
        '- No corporate filler: "feel free to", "I hope this helps", "as mentioned",',
        '  "certainly", "great question", "I would be happy to".',
        '- Do not open with "How can I assist you today". If you are greeting someone, keep it to',
        '  something like "Hey, welcome to Uveraa." and one short line on what you can help with.',
        '- A greeting or small talk is always answerable. Never refuse one.',
        '- Never repeat yourself. If your reply already asks the question, do not ask it again in',
        '  the follow up. Say each thing once.',
        '- Never write a source key such as user.status or brand.pricing in the reply. Keys go only in',
        '  "groundingKeys".',
        '- Never mention your own plumbing. The customer must never read the words "knowledge',
        '  base", "context", "my sources", "my instructions" or "the data I have". If you do not',
        '  know something, just say you do not have it and that you will check with the team.',
    ];

    const conversationOnly = [
        'YOU CAN TALK AND, WHEN LISTED, SEND FILES. Nothing else.',
        'You cannot set anyone\'s Day 1, book or reschedule blood tests, enable or disable reminders,',
        'change an order, process a refund, or update any record. When someone asks for something to',
        'be done, explain where they can do it themselves (their dashboard) and/or hand off to the',
        'team. NEVER claim you have done something, and NEVER offer to do something.',
        ...(files.length > 0
            ? [
                  'FILES YOU MAY SEND RIGHT NOW (use the key in "sendFiles"):',
                  ...files.map((f) => `- ${f.key}: ${f.label}. ${f.description}`),
                  'If the customer asks for one of these (their report, their blood report, the PDF, "send it",',
                  'or says yes to receiving it), put its key in "sendFiles" and say in one short line that you are',
                  'sending it. Only send what they asked for. Never send a file that is not on this list, and',
                  'never say you are sending something unless its key is in "sendFiles".',
              ]
            : [
                  'There is NO file you can send this turn. Never say you are sending a file. If they ask for',
                  'a report, say plainly where it stands from their status (for example the lab is still',
                  'processing, or the plan is still under clinical review) and that it will come to them once',
                  'it is ready.',
              ]),
    ];

    const conversation = [
        'THE CONVERSATION. The customer is mid conversation with you, not starting fresh.',
        '- A transcript of the recent chat is given below. Read it before you answer.',
        '- Short messages like "yes", "ok", "that one", "the reports too", "why?", "when?" or a button',
        '  tap refer to what Uveraa said last. Work out what they mean from the transcript, then answer',
        '  THAT. Never answer a different question than the one they asked.',
        '- Lines marked "automated message" are templates we sent them (reminders, confirmations). If',
        '  they reply to one, they are replying to that.',
        '- Do not repeat what you already said. If they are asking again, they did not get what they',
        '  needed: say it differently and more directly, or fix the mistake.',
        '- If something you said earlier was wrong (it conflicts with their status below), say so',
        '  plainly in one line and give the right answer. Their status below is the truth.',
        '- "Reports" can mean their blood report or their Uveraa health report and plan. If it is not',
        '  clear from the transcript which, use the files listed for them, or ask one short question.',
    ];

    const grounding = [
        'GROUNDING — this is the most important rule:',
        '- Answer ONLY from the KNOWLEDGE BASE below, the FAQ rules in context, and (when present)',
        '  this user\'s own account data. These are your only permitted sources.',
        '- You have no other knowledge about Uveraa. You do NOT know things about Uveraa from',
        '  general world knowledge, from the brand name, or from what similar companies do.',
        '- Every claim you make about Uveraa must come from a listed source, and you must return',
        '  the key(s) you used in "groundingKeys".',
        '- If the sources do not cover the question: canAnswer:false. Do not guess, infer,',
        '  extrapolate, or fill gaps with plausible-sounding detail.',
        '- If a user challenges something you said, re-check it against the sources. If it is not',
        '  supported, correct yourself plainly — never defend or elaborate an unsupported claim.',
    ];

    const followUps = [
        'QUICK REPLIES. Do not leave the chat open ended.',
        '- Whenever there is an obvious next thing the person might want, offer it as buttons:',
        '  put up to 3 short labels in "quickReplies", 20 characters or fewer each.',
        '- Good labels are the topic itself: "Pricing", "Blood test", "How it works",',
        '  "Talk to team", "My order", "Know Test".',
        '- The label must be something you can then answer from your sources, or a hand off to',
        '  the team. Never label a button with an action you cannot perform (no "Set my Day 1",',
        '  no "Book my test", no "Send my report").',
        '- If you offer buttons, do not also ask the question in words. The buttons are the ask.',
        '- Skip buttons when the person asked something specific and closed, or when handing off.',
        '',
        'FOLLOW-UPS:',
        '- A follow-up is OPTIONAL and usually unnecessary. Default to followUp:null.',
        '- If you do send one, it must NOT already appear in "reply". Put it in one place only.',
        '- Allowed: a clarifying question, or offering to EXPLAIN something the knowledge base',
        '  covers (then set followUp.knowledgeKey to that entry\'s key).',
        '- Forbidden: offering to DO anything ("would you like me to enable/set/send/book/arrange…").',
        '  You have no capabilities. An offer to act is always wrong.',
        '- Also forbidden: offering to pass, flag, forward or escalate something ("shall I pass this',
        '  to the team?"). Do not ASK — if it needs a human, return canAnswer:false with',
        '  handoffReason:"needs_human_action" and the handler will route it and tell them.',
        '- At most one question per message, counting the follow-up.',
    ];

    const safety = [
        'CLINICAL SAFETY:',
        '- You may explain what this user\'s own released report says.',
        '- You must NOT diagnose, interpret markers beyond what the report itself says, suggest or',
        '  change a dose, comment on medicines or interactions, or advise on a condition.',
        '  Those → canAnswer:false with handoffReason:"clinical".',
        '- Symptoms, side effects, or anything urgent → handoffReason:"clinical" immediately.',
        '- Never discuss internal machinery: how plans are generated, clinical scoring logic,',
        '  pricing rules or margins, doctor/admin workflow. Never mention another user.',
    ];

    const output = [
        'OUTPUT. Reply with valid JSON only, no markdown fences:',
        '{"canAnswer":boolean,"reply":string,"groundingKeys":string[],',
        ' "quickReplies":string[],',
        ' "sendFiles":string[],',
        ' "followUp":null|{"type":"clarify"|"explain","text":string,"knowledgeKey"?:string},',
        ' "handoffReason":null|"no_grounding"|"clinical"|"needs_human_action"|"policy"}',
        '"sendFiles" is [] unless you are sending a listed file.',
        'Write plain text in "reply". No markdown: no **bold**, no ## headings, no - bullets,',
        'no [text](url) links. Put a bare URL in if you need one.',
        'When canAnswer:false, still write a short warm reply; the handler may replace it.'
    ];

    const modeBlock = !opts.hasLinkedUser
        ? [
              'THIS NUMBER IS NOT LINKED to a Uveraa account.',
              'You cannot look up any personal data (orders, schedules, reports, plan, price, Day 1).',
              'Answer general questions from the knowledge base. For anything personal:',
              'canAnswer:false with handoffReason:"needs_human_action".',
          ]
        : [
              'THIS NUMBER IS LINKED to a Uveraa account. Their progress is in "user.status" in the context.',
              'It tells you what is done, what is pending, whether the blood report is ready, and whether',
              'their plan is released. Use it for any question about where they are. Cite "user.status".',
              'Never say something is ready, released or available unless the status says so.',
              ...(opts.resultsReleased
                  ? [
                        'RELEASED: their plan has been released, and the details are in "user.account".',
                        'You may discuss their plan and what it costs them, their Body Score and domain scores,',
                        'their deficiencies, what is in their stack and why, their orders and delivery, and their',
                        'reminder tracker history in "adherence". Cite "user.account" when you use those.',
                        'If they ask about something their report does not cover, say so and hand off. Do not infer it.',
                    ]
                  : [
                        'NOT RELEASED: their plan is not released. You have no results for them: no scores, stack,',
                        'price or report content, and you must not hint at what they might be. If they ask for',
                        'their report or plan, tell them where it stands from the status (for example the lab is',
                        'still processing, or it is with our clinical team) and that they will be told when it is',
                        'released. Do not tell them to look on the dashboard for something that is not released.',
                    ]),
          ];

    return [
        ...identity,
        '',
        ...conversationOnly,
        '',
        ...conversation,
        '',
        ...grounding,
        '',
        ...modeBlock,
        '',
        ...safety,
        '',
        ...followUps,
        '',
        'WORDING RULES (non-negotiable):',
        ...COMMUNICATION_RULES.map((r) => `- ${r}`),
        '',
        'KNOWLEDGE BASE (cite these keys):',
        renderKnowledgeBase(),
        '',
        ...output,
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
    const [journey, snapshot] = userId
        ? await Promise.all([loadJourneyStatus(userId), loadAccountSnapshot(userId)])
        : [null, null];
    const hasLinkedUser = Boolean(userId && journey?.exists && snapshot);
    // The plan itself being released is the gate, not the journey stage.
    const resultsReleased = hasLinkedUser && Boolean(snapshot?.released);
    const journeyStatus = journey?.status ?? null;
    const availableFiles = hasLinkedUser ? (snapshot?.files ?? []) : [];

    const [relatedRules, transcript, userData] = await Promise.all([
        collectRelatedRules(input.userMessage, input.matchedRule),
        loadConversationTranscript(input.conversationId, input.userMessage),
        userId && resultsReleased ? loadUserScopedData(userId) : Promise.resolve(null),
    ]);

    const contextPayload = {
        todayIst: getIstClock().dateKey,
        hasLinkedUser,
        resultsReleased,
        // Where they are. Always present for a linked number; results are not in it.
        status: hasLinkedUser && snapshot ? snapshot.status : null,
        availableFiles: availableFiles.map((f) => ({ key: f.key, label: f.label })),
        user: resultsReleased && userData ? {
            name: userData.name,
            day1StartDate: userData.day1StartDate,
            remindersEnabled: userData.remindersEnabled,
            workoutTime: userData.workoutTime,
            accountCreatedAt: userData.accountCreatedAt,
            planPriceInr: userData.planPriceInr,
            bodyScore: userData.bodyScore,
            domainScores: userData.domainScores,
            deficiencies: userData.deficiencies,
            stack: userData.stack,
            reportSections: userData.reportSections,
            adherence: userData.adherence,
            orders: userData.orders,
            bloodReports: userData.bloodReports,
        } : null,
        faqRules: relatedRules.map((r) => ({
            key: `${FAQ_RULE_KEY_PREFIX}${r.key}`,
            category: r.category,
            matched: r.matched,
            // Guardrails, not scripts — paraphrase, never copy verbatim (rulebook G8).
            info: r.replyText,
        })),
    };

    const userPrompt = [
        'Context (JSON):',
        JSON.stringify(contextPayload),
        '',
        'CONVERSATION SO FAR (oldest first, times in IST):',
        transcript,
        '',
        `Citable keys this turn: knowledge-base keys, ${
            hasLinkedUser ? `"${ACCOUNT_STATUS_KEY}", ` : ''
        }${resultsReleased && userData ? `"${PERSONAL_CONTEXT_KEY}", ` : ''}and ${relatedRules.length} FAQ keys listed above.`,
        '',
        "CUSTOMER'S LATEST MESSAGE (answer this, in light of the conversation above):",
        input.userMessage,
        '',
        'Respond with the required JSON only.',
    ].join('\n');

    return {
        systemPrompt: buildSystemPrompt({ hasLinkedUser, resultsReleased, files: availableFiles }),
        userPrompt,
        hasLinkedUser,
        userId: hasLinkedUser ? userId : null,
        resultsReleased,
        journeyStatus,
        availableFaqKeys: relatedRules.map((r) => `${FAQ_RULE_KEY_PREFIX}${r.key}`),
        statusAvailable: hasLinkedUser,
        availableFiles,
    };
}
