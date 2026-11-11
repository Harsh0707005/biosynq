/**
 * The agent loop, and the confirmation gate.
 *
 * The gate is the part that matters. A `write` or `destructive` tool call is never executed in
 * the turn the model asked for it: the loop stops, hands the admin a preview built from a live
 * read, and ends the turn. Execution happens on the next request, and only for the calls the
 * admin approved — the arguments come out of the signed state, not out of that request, so what
 * runs is exactly what was shown.
 *
 * One API constraint shapes the rest: an assistant message carrying `tool_calls` has to be
 * followed by a `tool` message for every one of those ids before the model will speak again. So
 * a batch mixing reads with a write cannot be answered until the write is decided. The reads in
 * such a batch still run immediately — they are safe, and their output is what makes the preview
 * worth reading — and their results are parked in the state until the write's fate is known.
 */

import {
    AgentModelError,
    callWithTools,
    type ApiMessage,
    type ToolCall,
    type ToolDefinition,
} from './openaiClient';
import { buildSystemPrompt } from './prompt';
import { TOOLS, TOOLS_BY_NAME } from './registry';
import type { AgentState } from './state';
import type { AgentDecision, AgentStep, AgentTool, PendingAction, ToolContext } from './types';

/** Model turns per request. Each can batch several tool calls, so this is generous. */
const MAX_MODEL_TURNS = 8;
/** Tool output handed back to the model, per call. Beyond this it is truncated, not dropped. */
const MAX_RESULT_CHARS = 9000;

const TOOL_DEFINITIONS: ToolDefinition[] = TOOLS.map((tool) => ({
    type: 'function',
    function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.schema as unknown as Record<string, unknown>,
    },
}));

export interface RunResult {
    reply: string;
    steps: AgentStep[];
    pending: PendingAction[];
    state: AgentState;
}

export class AgentUsageError extends Error {}

/** A tool call the model made, with its arguments decoded. */
interface DecodedCall {
    id: string;
    name: string;
    input: Record<string, unknown>;
    /** Set when the model emitted arguments that are not valid JSON. */
    error: string | null;
}

function decodeCalls(calls: ToolCall[]): DecodedCall[] {
    return calls.map((call) => {
        const raw = call.function.arguments?.trim();
        if (!raw) return { id: call.id, name: call.function.name, input: {}, error: null };
        try {
            const parsed = JSON.parse(raw) as unknown;
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                return {
                    id: call.id,
                    name: call.function.name,
                    input: {},
                    error: 'Arguments must be a JSON object.',
                };
            }
            return {
                id: call.id,
                name: call.function.name,
                input: parsed as Record<string, unknown>,
                error: null,
            };
        } catch {
            return {
                id: call.id,
                name: call.function.name,
                input: {},
                error: 'Arguments were not valid JSON. Send them again as a JSON object.',
            };
        }
    });
}

function serialise(value: unknown): string {
    let text: string;
    try {
        text = JSON.stringify(value, null, 0) ?? 'null';
    } catch {
        text = String(value);
    }
    if (text.length <= MAX_RESULT_CHARS) return text;
    return `${text.slice(0, MAX_RESULT_CHARS)}\n…truncated. Narrow the query — fewer rows, or a specific id.`;
}

/** Reads the error the admin endpoints use, so a refusal reads as a sentence not a status code. */
function errorFrom(value: unknown): string | null {
    if (!value || typeof value !== 'object') return null;
    const v = value as Record<string, unknown>;
    if (typeof v.error === 'string') return v.error;
    if (v.body && typeof v.body === 'object') {
        const body = v.body as Record<string, unknown>;
        if (typeof body.error === 'string') return body.error;
    }
    return null;
}

function isFailure(value: unknown): boolean {
    if (!value || typeof value !== 'object') return false;
    const v = value as Record<string, unknown>;
    if (v.ok === false) return true;
    return typeof v.error === 'string';
}

function summarise(value: unknown, ok: boolean): string {
    if (!ok) return errorFrom(value) ?? 'Failed.';
    const message = errorFrom(value);
    if (message) return message;
    if (value && typeof value === 'object') {
        const v = value as Record<string, unknown>;
        const body = (v.body ?? v) as Record<string, unknown>;
        // A single record summarises as what it is, before any row counting: an overview of
        // someone with no orders is not "0 rows".
        if (typeof body.userId === 'string' && typeof body.name === 'string') return body.name;
        if (typeof body.ipdId === 'string') {
            return `v${body.version ?? '?'} · ${body.state ?? 'unknown state'}`;
        }
        if (typeof body.orderId === 'string') {
            return `${body.uvOrderId ?? body.orderId} · ${body.status ?? 'unknown status'}`;
        }
        if (typeof body.matchCount === 'number') return `${body.matchCount} match(es)`;
        if (Array.isArray(body.matches)) return `${body.matches.length} match(es)`;
        if (typeof body.total === 'number') return `${body.total} row(s)`;
        if (Array.isArray(body.users)) return `${body.users.length} row(s)`;
        if (Array.isArray(body.orders)) return `${body.orders.length} row(s)`;
        if (Array.isArray(body.ipds)) return `${body.ipds.length} row(s)`;
        if (body.success === true || body.ok === true) return 'Done';
    }
    return 'Done';
}

async function execute(
    tool: AgentTool,
    input: Record<string, unknown>,
    ctx: ToolContext,
): Promise<{ text: string; ok: boolean; summary: string }> {
    try {
        const raw = await tool.run(input, ctx);
        const ok = !isFailure(raw);
        return { text: serialise(raw), ok, summary: summarise(raw, ok) };
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[admin-agent] tool ${tool.name} threw:`, err);
        return {
            text: serialise({ error: `The ${tool.name} call failed: ${message}` }),
            ok: false,
            summary: message.slice(0, 160),
        };
    }
}

const toolMessage = (id: string, content: string): ApiMessage => ({
    role: 'tool',
    tool_call_id: id,
    content,
});

const normalisePhrase = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Settles the previous turn's pending actions and produces one `tool` message per call.
 *
 * The approval is matched to a tool_call id, and the arguments come from the state, so an
 * approval cannot be transplanted onto a different call or a different target. Results go back
 * in the order the model asked for them.
 */
async function settlePending(
    state: AgentState,
    decisions: AgentDecision[],
    ctx: ToolContext,
): Promise<{ messages: ApiMessage[]; steps: AgentStep[] }> {
    const byId = new Map(decisions.map((d) => [d.id, d]));
    const results = new Map<string, string>(Object.entries(state.done));
    const steps: AgentStep[] = [];

    for (const action of state.pending) {
        const decision = byId.get(action.id);
        const tool = TOOLS_BY_NAME.get(action.tool);

        const refuse = (reason: string) => {
            results.set(action.id, reason);
            steps.push({
                id: action.id,
                tool: action.tool,
                label: action.label,
                risk: action.risk,
                ok: false,
                summary: reason,
            });
        };

        if (!tool) {
            refuse('That tool no longer exists. Nothing was done.');
            continue;
        }
        if (!decision || !decision.approve) {
            refuse(
                'The admin rejected this. Nothing was done. Tell them it was not done and stop — ' +
                    'do not call this tool again and do not offer it again unless they ask for it.',
            );
            continue;
        }
        if (action.risk === 'destructive') {
            const expected = action.preview.phrase ?? '';
            if (!expected) {
                refuse('This destructive action had no confirmation phrase, so it was blocked.');
                continue;
            }
            if (normalisePhrase(decision.confirmText ?? '') !== normalisePhrase(expected)) {
                refuse('The confirmation phrase did not match. Nothing was done.');
                continue;
            }
        }

        const outcome = await execute(tool, action.input, ctx);
        results.set(action.id, outcome.text);
        steps.push({
            id: action.id,
            tool: action.tool,
            label: action.label,
            risk: action.risk,
            ok: outcome.ok,
            summary: outcome.summary,
        });
    }

    // Every id the paused turn asked about has to come back, in the order it asked.
    const ordered = state.order.length > 0 ? state.order : [...results.keys()];
    const messages: ApiMessage[] = [];
    for (const id of ordered) {
        messages.push(toolMessage(id, results.get(id) ?? 'No result was produced for this call.'));
        results.delete(id);
    }
    for (const [id, content] of results) messages.push(toolMessage(id, content));

    return { messages, steps };
}

export async function runAgent(opts: {
    state: AgentState;
    message?: string;
    decisions?: AgentDecision[];
    ctx: ToolContext;
    signal?: AbortSignal;
}): Promise<RunResult> {
    const state: AgentState = {
        ...opts.state,
        messages: [...opts.state.messages],
        pending: [...opts.state.pending],
        done: { ...opts.state.done },
        order: [...(opts.state.order ?? [])],
    };
    const steps: AgentStep[] = [];

    if (state.pending.length > 0) {
        if (!opts.decisions || opts.decisions.length === 0) {
            throw new AgentUsageError(
                'There are actions waiting on an approval. Approve or reject them before sending another message.',
            );
        }
        const settled = await settlePending(state, opts.decisions, opts.ctx);
        state.messages.push(...settled.messages);
        steps.push(...settled.steps);
        state.pending = [];
        state.done = {};
        state.order = [];
    } else if (opts.decisions && opts.decisions.length > 0) {
        throw new AgentUsageError('Nothing is waiting for approval.');
    }

    if (opts.message?.trim()) {
        state.messages.push({ role: 'user', content: opts.message.trim() });
    }

    if (state.messages.length === 0) {
        throw new AgentUsageError('Send a message.');
    }

    const system = buildSystemPrompt();

    for (let turn = 0; turn < MAX_MODEL_TURNS; turn++) {
        const result = await callWithTools({
            system,
            messages: state.messages,
            tools: TOOL_DEFINITIONS,
            ...(opts.signal ? { signal: opts.signal } : {}),
        });

        state.messages.push(result.message);
        const reply = (result.message.content ?? '').trim();
        const calls = decodeCalls(result.message.tool_calls ?? []);

        if (calls.length === 0) {
            return { reply, steps, pending: [], state };
        }

        const needsApproval = (call: DecodedCall) => {
            if (call.error) return false;
            const tool = TOOLS_BY_NAME.get(call.name);
            return Boolean(tool) && tool!.risk !== 'read';
        };
        const gated = calls.filter(needsApproval);

        /** Runs now, either because it is a read or because it cannot be run at all. */
        const runUnGated = async (call: DecodedCall): Promise<string> => {
            if (call.error) {
                steps.push({
                    id: call.id,
                    tool: call.name,
                    label: call.name,
                    risk: 'read',
                    ok: false,
                    summary: call.error,
                });
                return serialise({ error: call.error });
            }
            const tool = TOOLS_BY_NAME.get(call.name);
            if (!tool) {
                steps.push({
                    id: call.id,
                    tool: call.name,
                    label: call.name,
                    risk: 'read',
                    ok: false,
                    summary: 'Unknown tool',
                });
                return serialise({ error: `There is no tool called "${call.name}".` });
            }
            const outcome = await execute(tool, call.input, opts.ctx);
            steps.push({
                id: call.id,
                tool: call.name,
                label: tool.label(call.input),
                risk: tool.risk,
                ok: outcome.ok,
                summary: outcome.summary,
            });
            return outcome.text;
        };

        // Nothing needs approving: run it all and let the model carry on in this same request.
        if (gated.length === 0) {
            for (const call of calls) {
                state.messages.push(toolMessage(call.id, await runUnGated(call)));
            }
            continue;
        }

        // Something needs approving. Run everything else now, park it, and build a preview for
        // each gated call from a fresh read of its target.
        const done: Record<string, string> = {};
        for (const call of calls) {
            if (needsApproval(call)) continue;
            done[call.id] = await runUnGated(call);
        }

        const pending: PendingAction[] = [];
        for (const call of gated) {
            const tool = TOOLS_BY_NAME.get(call.name)!;
            let preview;
            try {
                preview = tool.preview
                    ? await tool.preview(call.input, opts.ctx)
                    : { title: tool.label(call.input) };
            } catch (err) {
                console.error(`[admin-agent] preview for ${tool.name} failed:`, err);
                preview = {
                    title: tool.label(call.input),
                    warnings: ['The target could not be read, so this is unverified. Check it first.'],
                };
            }
            pending.push({
                id: call.id,
                tool: tool.name,
                label: tool.label(call.input),
                risk: tool.risk as 'write' | 'destructive',
                input: call.input,
                preview,
            });
        }

        state.done = done;
        state.order = calls.map((c) => c.id);
        state.pending = pending;
        return { reply, steps, pending, state };
    }

    return {
        reply:
            'I stopped after working through several steps without finishing. Tell me the next single step and I will take it.',
        steps,
        pending: [],
        state,
    };
}

export { AgentModelError };
