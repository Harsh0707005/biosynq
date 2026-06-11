/**
 * Uveraa WhatsApp AI Engine
 *
 * Uses Anthropic Claude API (with OpenAI fallback) to power the sales agent.
 */

import {
    buildSystemPrompt,
    buildActionExtractionPrompt,
    buildQuestionnairePrompt,
    ConversationState,
    JourneyPhase,
    UserSegment,
} from './uveraaSystemPrompt';
import { resolveAnthropicFileId } from '@/lib/anthropic/resolveFile';
import { sendWhatsAppTemplateMessage } from './sendWhatsapp';

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const CLAUDE_MODEL = process.env.WHATSAPP_CLAUDE_MODEL || 'claude-sonnet-4-6';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------
interface AnthropicTool {
    name: string;
    description: string;
    input_schema: {
        type: 'object';
        properties: Record<string, { type: string; description?: string; items?: { type: string } }>;
        required?: string[];
    };
}

const SEND_TEMPLATE_TOOL: AnthropicTool = {
    name: 'send_template_message',
    description:
        'Send a pre-approved WhatsApp template message to the current user. ' +
        'Use ONLY when the rulebook explicitly instructs sending a specific template in this scenario. ' +
        'Do NOT mention the template to the user — send it silently and continue the conversation naturally.',
    input_schema: {
        type: 'object',
        properties: {
            template_name: {
                type: 'string',
                description: 'Exact name of the approved WhatsApp template (lowercase with underscores, e.g. "blood_work_reminder")',
            },
            parameters: {
                type: 'array',
                items: { type: 'string' },
                description: 'Variable values in order for {{1}}, {{2}}, etc. Omit if the template has no variables.',
            },
        },
        required: ['template_name'],
    },
};

export interface ConversationTurn {
    role: 'user' | 'assistant';
    content: string;
}

export interface AgentReply {
    text: string;
    quickReplies?: string[];
}

function parseAgentReply(raw: string): AgentReply {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
        try {
            const parsed = JSON.parse(match[0]) as { text?: unknown; quickReplies?: unknown };
            if (typeof parsed.text === 'string' && parsed.text.trim()) {
                const quickReplies = Array.isArray(parsed.quickReplies)
                    ? (parsed.quickReplies as unknown[])
                          .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
                          .slice(0, 3)
                    : undefined;
                return {
                    text: parsed.text.trim(),
                    ...(quickReplies?.length ? { quickReplies } : {}),
                };
            }
        } catch {}
    }
    return { text: raw };
}

export interface ExtractedAction {
    action:
        | 'continue_sales'
        | 'start_questionnaire'
        | 'upload_blood_report'
        | 'book_blood_test'
        | 'skip_blood_work'
        | 'escalate_medical'
        | 'escalate_vegan'
        | 'payment_interest'
        | 'check_order_status'
        | 'day1_confirm'
        | 'pause_subscription'
        | 'cancel'
        | 'restart'
        | 'human_agent';
    escalationReason?: string;
    segment?: UserSegment;
}

// ---------------------------------------------------------------------------
// JSON parsing helper
// ---------------------------------------------------------------------------
function parseJson<T>(text: string): T | null {
    try {
        return JSON.parse(text) as T;
    } catch {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) return null;
        try {
            return JSON.parse(match[0]) as T;
        } catch {
            return null;
        }
    }
}

// ---------------------------------------------------------------------------
// Anthropic API call
// ---------------------------------------------------------------------------
async function callAnthropic(
    systemPrompt: string,
    messages: ConversationTurn[],
    maxTokens = 512,
    rulebookFileIds?: string[],
    tools?: AnthropicTool[],
    toolExecutor?: (name: string, input: Record<string, unknown>) => Promise<string>
): Promise<string | null> {
    if (!ANTHROPIC_API_KEY) return null;

    const hasFiles = rulebookFileIds && rulebookFileIds.length > 0;

    // When files are attached, the first user message must use an array of content
    // blocks with document entries prepended (Anthropic Files API requirement).
    let formattedMessages: unknown[];
    if (hasFiles) {
        let filesAttached = false;
        formattedMessages = messages.map((turn) => {
            if (!filesAttached && turn.role === 'user') {
                filesAttached = true;
                return {
                    role: 'user',
                    content: [
                        ...rulebookFileIds.map((fid) => ({
                            type: 'document',
                            source: { type: 'file', file_id: fid },
                        })),
                        { type: 'text', text: turn.content },
                    ],
                };
            }
            return { role: turn.role, content: turn.content };
        });
    } else {
        formattedMessages = messages;
    }

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
    };
    if (hasFiles) headers['anthropic-beta'] = 'files-api-2025-04-14';

    const baseBody = {
        model: CLAUDE_MODEL,
        max_tokens: maxTokens,
        system: systemPrompt,
        ...(tools?.length ? { tools } : {}),
    };

    try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers,
            body: JSON.stringify({ ...baseBody, messages: formattedMessages }),
        });

        if (!res.ok) {
            console.error('[aiEngine] Anthropic error:', await res.text());
            return null;
        }

        const data = await res.json();

        // Handle tool use: execute the tool and make a follow-up call
        if (data.stop_reason === 'tool_use' && toolExecutor && Array.isArray(data.content)) {
            const toolUseBlock = data.content.find(
                (b: { type: string }) => b.type === 'tool_use'
            ) as { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> } | undefined;

            if (toolUseBlock) {
                let toolResult: string;
                try {
                    toolResult = await toolExecutor(toolUseBlock.name, toolUseBlock.input ?? {});
                } catch (err) {
                    toolResult = `Error executing tool: ${String(err)}`;
                }

                const continuationMessages = [
                    ...formattedMessages,
                    { role: 'assistant', content: data.content },
                    { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseBlock.id, content: toolResult }] },
                ];

                const res2 = await fetch('https://api.anthropic.com/v1/messages', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ ...baseBody, messages: continuationMessages }),
                });

                if (!res2.ok) {
                    console.error('[aiEngine] Anthropic tool-result error:', await res2.text());
                    return null;
                }

                const data2 = await res2.json();
                const text2 = data2?.content?.[0]?.text;
                return typeof text2 === 'string' ? text2.trim() : null;
            }
        }

        const text = data?.content?.[0]?.text;
        return typeof text === 'string' ? text.trim() : null;
    } catch (err) {
        console.error('[aiEngine] Anthropic call failed:', err);
        return null;
    }
}

// ---------------------------------------------------------------------------
// OpenAI fallback
// ---------------------------------------------------------------------------
async function callOpenAI(
    systemPrompt: string,
    messages: ConversationTurn[],
    maxTokens = 512
): Promise<string | null> {
    if (!OPENAI_API_KEY) return null;

    try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: OPENAI_MODEL,
                max_tokens: maxTokens,
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...messages,
                ],
            }),
        });

        if (!res.ok) {
            console.error('[aiEngine] OpenAI error:', await res.text());
            return null;
        }

        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        return typeof text === 'string' ? text.trim() : null;
    } catch (err) {
        console.error('[aiEngine] OpenAI call failed:', err);
        return null;
    }
}

// ---------------------------------------------------------------------------
// Primary call: Anthropic first, OpenAI fallback
// ---------------------------------------------------------------------------
async function callAI(
    systemPrompt: string,
    messages: ConversationTurn[],
    maxTokens = 512,
    rulebookFileIds?: string[],
    tools?: AnthropicTool[],
    toolExecutor?: (name: string, input: Record<string, unknown>) => Promise<string>
): Promise<string | null> {
    const result = await callAnthropic(systemPrompt, messages, maxTokens, rulebookFileIds, tools, toolExecutor);
    if (result) return result;
    // OpenAI fallback: files and tools not forwarded; system prompt carries full knowledge if needed
    return callOpenAI(systemPrompt, messages, maxTokens);
}

// ---------------------------------------------------------------------------
// Context management — rolling window + auto-summary
// ---------------------------------------------------------------------------

/** How many recent turns to keep verbatim */
const RECENT_TURNS_KEEP = 14;
/** When total turns exceed this, compress the older ones into a summary */
const SUMMARIZE_THRESHOLD = 22;

export interface BuiltContext {
    /** Compact summary of older turns, or null if conversation is short */
    summary: string | null;
    /** Last RECENT_TURNS_KEEP turns, verbatim */
    recentTurns: ConversationTurn[];
}

/** Parse the raw stored context array into BuiltContext */
export function buildContext(context: unknown): BuiltContext {
    if (!Array.isArray(context)) return { summary: null, recentTurns: [] };

    let summary: string | null = null;
    const turns: ConversationTurn[] = [];

    for (const entry of context) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const e = entry as Record<string, unknown>;
        // Special entry written by compressContext
        if (e.role === 'context_summary' && typeof e.text === 'string') {
            summary = e.text.trim();
            continue;
        }
        const role = e.role;
        const text = e.text;
        if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) continue;
        turns.push({ role: role as 'user' | 'assistant', content: text.trim() });
    }

    return { summary, recentTurns: turns.slice(-RECENT_TURNS_KEEP) };
}

/** Backward-compat alias — returns just the recent turns */
export function buildTurns(context: unknown): ConversationTurn[] {
    return buildContext(context).recentTurns;
}

/** Produce a compact summary of old turns (called from conversation.ts) */
export async function summarizeOldTurns(turns: ConversationTurn[]): Promise<string> {
    if (turns.length === 0) return '';

    const systemPrompt = `You summarise WhatsApp conversations between a health-supplement sales agent (Uveraa) and a potential customer.
Write a compact, factual summary in 3-6 sentences covering:
- What the user's main health concern/goal is
- What has been discussed (product, pricing, process, questionnaire progress)
- Any safety flags mentioned (medications, conditions, pregnancy)
- Where the conversation left off
Write in third-person. Be specific, not generic. No bullet points.`;

    const dialogue = turns.map((t) => `${t.role === 'user' ? 'User' : 'Agent'}: ${t.content}`).join('\n');
    const result = await callAI(systemPrompt, [{ role: 'user', content: dialogue }], 300);
    return result || turns.map((t) => `${t.role}: ${t.content}`).join(' | ').slice(0, 600);
}

/**
 * Called from appendContext after adding a new turn.
 * If total raw turns exceed SUMMARIZE_THRESHOLD, summarise the oldest chunk
 * and replace them with a single context_summary entry.
 * Returns the new context array to store in DB.
 */
export async function compressContextIfNeeded(
    rawContext: unknown[]
): Promise<unknown[]> {
    // Separate existing summary entry and regular turns
    let existingSummary: string | null = null;
    const turns: Array<{ role: string; text: string; at: string }> = [];

    for (const entry of rawContext) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const e = entry as Record<string, unknown>;
        if (e.role === 'context_summary' && typeof e.text === 'string') {
            existingSummary = e.text;
            continue;
        }
        if ((e.role === 'user' || e.role === 'assistant') && typeof e.text === 'string') {
            turns.push({ role: e.role as string, text: e.text as string, at: (e.at as string) || '' });
        }
    }

    if (turns.length <= SUMMARIZE_THRESHOLD) {
        // No compression needed — return as-is (preserve existing summary if any)
        if (existingSummary) {
            return [{ role: 'context_summary', text: existingSummary, at: new Date().toISOString() }, ...turns];
        }
        return rawContext;
    }

    // Compress: summarise everything except the last RECENT_TURNS_KEEP turns
    const toSummarise = turns.slice(0, turns.length - RECENT_TURNS_KEEP);
    const toKeep = turns.slice(turns.length - RECENT_TURNS_KEEP);

    const oldContent = toSummarise.map((t) => ({ role: t.role as 'user' | 'assistant', content: t.text }));
    // Include existing summary as prefix context
    if (existingSummary) {
        oldContent.unshift({ role: 'assistant', content: `[Previous summary]: ${existingSummary}` });
    }

    const newSummary = await summarizeOldTurns(oldContent);

    return [
        { role: 'context_summary', text: newSummary, at: new Date().toISOString() },
        ...toKeep,
    ];
}

// ---------------------------------------------------------------------------
// Generate sales agent reply
// ---------------------------------------------------------------------------
export async function generateSalesReply(options: {
    userMessage: string;
    userName?: string | null;
    userSegment?: UserSegment | null;
    journeyPhase?: JourneyPhase | null;
    conversationState?: ConversationState;
    context: unknown;
    /** Phone number of the current user — enables the send_template_message tool */
    recipientPhone?: string;
}): Promise<AgentReply> {
    const { summary, recentTurns } = buildContext(options.context);

    // Resolve the WhatsApp rulebook file uploaded via admin panel (DB → env → Anthropic API list)
    const rulebookFileId = await resolveAnthropicFileId('WHATSAPP_SALES_RULEBOOK').catch(() => null);
    const rulebookFileIds = rulebookFileId ? [rulebookFileId] : undefined;

    const summaryAddon = summary
        ? `\n\n=== CONVERSATION SUMMARY (EARLIER MESSAGES) ===\n${summary}\n=== END SUMMARY ===`
        : '';

    // When the file is available, omit hardcoded FAQ/segments/tone from the system prompt
    const systemPrompt = buildSystemPrompt({
        userName: options.userName,
        userSegment: options.userSegment,
        journeyPhase: options.journeyPhase,
        conversationState: options.conversationState,
        withKnowledgeFile: !!rulebookFileId,
    }) + summaryAddon;

    const turns: ConversationTurn[] = [...recentTurns];
    const lastTurn = turns[turns.length - 1];
    if (!lastTurn || lastTurn.role !== 'user' || lastTurn.content !== options.userMessage.trim()) {
        turns.push({ role: 'user', content: options.userMessage });
    }

    if (turns.length === 0) {
        turns.push({ role: 'user', content: options.userMessage });
    }

    // Wire up the send_template_message tool when a recipient phone is available
    const tools = options.recipientPhone ? [SEND_TEMPLATE_TOOL] : undefined;
    const toolExecutor = options.recipientPhone
        ? async (name: string, input: Record<string, unknown>) => {
            if (name !== 'send_template_message') return 'Unknown tool';
            const templateName = String(input.template_name ?? '').trim();
            if (!templateName) return 'Error: template_name is required';
            const parameters = Array.isArray(input.parameters)
                ? (input.parameters as unknown[]).map(String)
                : [];
            const result = await sendWhatsAppTemplateMessage(options.recipientPhone!, {
                templateName,
                ...(parameters.length > 0
                    ? { components: [{ type: 'body' as const, parameters: parameters.map((p) => ({ type: 'text' as const, text: p })) }] }
                    : {}),
            });
            return result.success
                ? `Template "${templateName}" sent successfully.`
                : `Failed to send template "${templateName}": ${JSON.stringify(result.error)}`;
        }
        : undefined;

    const raw = await callAI(systemPrompt, turns, 500, rulebookFileIds, tools, toolExecutor);
    if (!raw) return { text: 'Let me check with our team and get back to you shortly.' };
    return parseAgentReply(raw);
}

// ---------------------------------------------------------------------------
// Extract structured action from user message
// ---------------------------------------------------------------------------
// Heuristic: detect obvious intents without an AI call
function heuristicAction(
    userMessage: string,
    lastAssistantMessage: string
): ExtractedAction['action'] | null {
    const msg = userMessage.toLowerCase().trim();
    const last = lastAssistantMessage.toLowerCase();

    // Affirmative replies when last AI message was about starting the questionnaire
    const questionnairePending =
        last.includes('questionnaire') ||
        last.includes('assessment') ||
        last.includes('start with') ||
        last.includes('want to start') ||
        last.includes('ready to start') ||
        last.includes('8 min') ||
        last.includes('8-10 min') ||
        last.includes('begin');

    const affirmative = /^(yes|yeah|yep|sure|ok|okay|let'?s go|go ahead|start|begin|proceed|absolutely|definitely|yup|haan|ha|theek hai|chalte hain)$/i.test(msg);

    if (affirmative && questionnairePending) return 'start_questionnaire';

    // Explicit questionnaire intent regardless of context
    if (/(start questionnaire|fill questionnaire|do questionnaire|start assessment|begin assessment|take assessment|start the quiz|do the quiz)/.test(msg)) {
        return 'start_questionnaire';
    }

    // Blood work choices
    if (/(upload.*report|send.*report|have.*report|my report)/.test(msg)) return 'upload_blood_report';
    if (/(book.*test|home.*collection|book.*blood|schedule.*test)/.test(msg)) return 'book_blood_test';

    // Escalation: medication names or keywords
    if (/(levothyroxine|thyronorm|metformin|warfarin|clopidogrel|aspirin.*cardiac|insulin|medication|taking.*medicine|on.*medication|pregnant|nursing|breastfeeding|vegan supplement)/.test(msg)) {
        if (/(pregnant|nursing|breastfeeding)/.test(msg)) return 'escalate_medical';
        if (/(vegan supplement)/.test(msg)) return 'escalate_vegan';
        return 'escalate_medical';
    }

    return null;
}

export async function extractAction(options: {
    userMessage: string;
    context: unknown;
    conversationState?: ConversationState;
}): Promise<ExtractedAction> {
    const { summary, recentTurns } = buildContext(options.context);
    const lastAssistant = [...recentTurns].reverse().find((t) => t.role === 'assistant')?.content || '';

    // Fast heuristic path — avoids an AI call for common patterns
    const heuristic = heuristicAction(options.userMessage, lastAssistant);
    if (heuristic) return { action: heuristic };

    const systemPrompt = buildActionExtractionPrompt();

    // Include summary + recent turns so classification is context-aware
    const contextLines: string[] = [];
    if (summary) contextLines.push(`[Conversation summary]: ${summary}`);
    contextLines.push(...recentTurns.slice(-8).map((t) => `${t.role}: ${t.content}`));

    const userPrompt = `Conversation context:\n${contextLines.join('\n')}\n\nLatest user message: "${options.userMessage}"\nCurrent state: ${options.conversationState || 'sales_chat'}\n\nExtract the action as JSON.`;

    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 150);

    if (!result) return { action: 'continue_sales' };

    const parsed = parseJson<Partial<ExtractedAction>>(result);
    if (!parsed?.action) return { action: 'continue_sales' };

    const validActions: ExtractedAction['action'][] = [
        'continue_sales', 'start_questionnaire', 'upload_blood_report', 'book_blood_test',
        'skip_blood_work', 'escalate_medical', 'escalate_vegan', 'payment_interest',
        'check_order_status', 'day1_confirm', 'pause_subscription', 'cancel', 'restart', 'human_agent',
    ];

    if (!validActions.includes(parsed.action as ExtractedAction['action'])) {
        return { action: 'continue_sales' };
    }

    return {
        action: parsed.action as ExtractedAction['action'],
        escalationReason: typeof parsed.escalationReason === 'string' ? parsed.escalationReason : undefined,
        segment: parsed.segment as UserSegment | undefined,
    };
}

// ---------------------------------------------------------------------------
// Generate questionnaire question message
// ---------------------------------------------------------------------------
export async function generateQuestionnaireMessage(options: {
    section: string;
    question: { id: string; question: string; type: string; options?: string[]; optional?: boolean };
    questionIndex: number;
    totalQuestions: number;
    previousAnswer?: string;
    userName?: string | null;
    context: unknown;
}): Promise<string> {
    const qPrompt = buildQuestionnairePrompt(
        options.section,
        options.question,
        options.questionIndex,
        options.totalQuestions
    );

    const { summary, recentTurns } = buildContext(options.context);

    // Summary tells the AI what health concerns, goals, and answers came up earlier
    const summaryLine = summary ? `\nConversation so far: ${summary}` : '';

    const systemPrompt = `You are Uveraa's friendly health guide conducting a health questionnaire over WhatsApp. ${qPrompt}${summaryLine}
Keep your message under 80 words. Natural, warm tone. Acknowledge the previous answer briefly when transitioning between sections.
Never use em dashes or excessive punctuation. No bullet lists — just natural text with numbered options when needed.
Never send website links.`;

    // Use last 6 recent turns for questionnaire context (enough to feel continuous)
    const contextTurns: ConversationTurn[] = [...recentTurns.slice(-6)];
    if (options.previousAnswer) {
        const last = contextTurns[contextTurns.length - 1];
        if (!last || last.role !== 'user' || last.content !== options.previousAnswer) {
            contextTurns.push({ role: 'user', content: options.previousAnswer });
        }
    }
    contextTurns.push({
        role: 'user',
        content: `Now ask the question: "${options.question.question}"`,
    });

    const result = await callAI(systemPrompt, contextTurns, 200);

    if (!result) {
        // Fallback: direct question
        if (options.question.options?.length) {
            const optList = options.question.options.map((o, i) => `${i + 1}. ${o}`).join('\n');
            const hint = options.question.type === 'multi'
                ? '\nReply with numbers separated by comma (e.g. 1,3)'
                : '\nReply with a number or option name';
            return `${options.question.question}\n\n${optList}${hint}`;
        }
        return options.question.question;
    }

    return result;
}

// ---------------------------------------------------------------------------
// Map free-text answer to a quiz option
// ---------------------------------------------------------------------------
export async function mapAnswerToOption(
    userMessage: string,
    question: string,
    options: string[]
): Promise<string | null> {
    if (!userMessage.trim()) return null;

    // Try exact/numbered match first (no AI needed)
    const trimmed = userMessage.trim();
    if (/^\d+$/.test(trimmed)) {
        const idx = Number(trimmed) - 1;
        if (idx >= 0 && idx < options.length) return options[idx];
    }
    const lower = trimmed.toLowerCase();
    const exact = options.find((o) => o.toLowerCase() === lower);
    if (exact) return exact;
    const partial = options.find((o) => o.toLowerCase().includes(lower) || lower.includes(o.toLowerCase()));
    if (partial) return partial;

    // AI fallback
    const systemPrompt = 'Map the user answer to one of the provided options. Respond ONLY with JSON: {"selectedOption":"<exact option text or empty string if no match>"}. If no confident match, return empty string.';
    const userPrompt = JSON.stringify({ question, options, userAnswer: userMessage });

    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 100);
    if (!result) return null;

    const parsed = parseJson<{ selectedOption?: string }>(result);
    const opt = parsed?.selectedOption?.trim();
    if (!opt) return null;
    return options.includes(opt) ? opt : null;
}

// ---------------------------------------------------------------------------
// Map multi-select answer to multiple options
// ---------------------------------------------------------------------------
export async function mapMultiAnswer(
    userMessage: string,
    options: string[]
): Promise<string[] | null> {
    const trimmed = userMessage.trim();
    if (!trimmed) return null;

    // Try comma-separated numbers or option names
    const tokens = trimmed.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
    const mapped: string[] = [];

    for (const token of tokens) {
        if (/^\d+$/.test(token)) {
            const idx = Number(token) - 1;
            if (idx >= 0 && idx < options.length) {
                mapped.push(options[idx]);
                continue;
            }
        }
        const lower = token.toLowerCase();
        const match = options.find((o) => o.toLowerCase() === lower)
            || options.find((o) => o.toLowerCase().includes(lower));
        if (match) mapped.push(match);
    }

    if (mapped.length > 0) {
        const unique = [...new Set(mapped)];
        const noneValues = ['None of the above', 'None of these'];
        if (unique.some((v) => noneValues.includes(v))) return [noneValues.find((v) => unique.includes(v))!];
        return unique.filter((v) => !noneValues.includes(v));
    }

    // AI fallback for multi-select
    const systemPrompt = 'The user wants to select multiple options. Respond ONLY with JSON: {"selectedOptions":["<option1>","<option2>"]}. Only include options that clearly match. Empty array if none match.';
    const userPrompt = JSON.stringify({ options, userAnswer: userMessage });

    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 150);
    if (!result) return null;

    const parsed = parseJson<{ selectedOptions?: string[] }>(result);
    if (!Array.isArray(parsed?.selectedOptions)) return null;
    const valid = parsed.selectedOptions.filter((o) => options.includes(o));
    return valid.length > 0 ? valid : null;
}

// ---------------------------------------------------------------------------
// Detect user segment from early messages
// ---------------------------------------------------------------------------
export async function detectSegment(messages: ConversationTurn[]): Promise<UserSegment> {
    if (messages.length === 0) return 'unknown';

    const systemPrompt = `Classify this WhatsApp user's segment for Uveraa (personalized supplements).

Segments:
A - "Random supplements" / confused what to take
B - Blood work believer / questionnaires don't work
C - Too many bottles / overwhelmed by complexity
D - "How do I know if this works?" / results skeptic
E - Multiple complaints at once
F - Generic supplement skeptic
G - Curious how it works
H - Metabolic health focused (cholesterol, glucose, BP)
I - General wellness / personal growth
J - Energy/fatigue complaint
K - Sleep issues
L - Multiple goals simultaneously

Respond ONLY with JSON: {"segment":"<A-L or unknown>"}`;

    const userPrompt = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
    const result = await callAI(systemPrompt, [{ role: 'user', content: userPrompt }], 50);

    if (!result) return 'unknown';
    const parsed = parseJson<{ segment?: string }>(result);
    const seg = parsed?.segment?.toUpperCase();
    if (seg && 'ABCDEFGHIJKL'.includes(seg) && seg.length === 1) return seg as UserSegment;
    return 'unknown';
}
