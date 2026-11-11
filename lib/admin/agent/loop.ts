/**
 * The agent loop, and the confirmation gate.
 *
 * The gate is the part that matters. A `write` or `destructive` tool call is never executed in
 * the same turn the model asked for it: the loop stops, hands the admin a preview built from a
 * live read, and ends the turn. Execution happens on the next request, and only for the calls the
 * admin approved — the arguments come out of the signed state, not out of that request, so what
 * runs is exactly what was shown.
 *
 * One API constraint shapes the rest: a reply to an assistant turn containing tool_use blocks
 * must carry a result for every one of them. So a batch mixing reads with a write cannot be
 * answered until the write is decided. The reads in such a batch still run immediately — they are
 * safe, and their output is what makes the preview worth reading — and their results are parked
 * in the state until the write's fate is known.
 */

import { callWithTools, AgentModelError, type ApiMessage, type ContentBlock } from './anthropicClient';
import { buildSystemPrompt } from './prompt';
import { TOOLS, TOOLS_BY_NAME } from './registry';
import type { AgentState } from './state';
import type { AgentDecision, AgentStep, AgentTool, PendingAction, ToolContext } from './types';

/** Model turns per request. Each can batch several tool calls, so this is generous. */
const MAX_MODEL_TURNS = 8;
/** Tool output handed back to the model, per call. Beyond this it is truncated, not dropped. */
const MAX_RESULT_CHARS = 9000;

const TOOL_DEFINITIONS = TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.schema as unknown as Record<string, unknown>,
}));

export interface RunResult {
    reply: string;
    steps: AgentStep[];
    pending: PendingAction[];
    state: AgentState;
}

export class AgentUsageError extends Error {}

function textOf(content: ContentBlock[]): string {
    return content
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text as string)
        .join('')
        .trim();
}

function toolUsesOf(content: ContentBlock[]): { id: string; name: string; input: Record<string, unknown> }[] {
    return content
        .filter((b) => b.type === 'tool_use')
        .map((b) => ({
            id: String(b.id ?? ''),
            name: String(b.name ?? ''),
            input: (b.input ?? {}) as Record<string, unknown>,
        }))
        .filter((u) => u.id && u.name);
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

const normalisePhrase = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Settles the previous turn's pending actions and produces the tool_result blocks for them.
 *
 * The approval is matched to a `tool_use` id, and the arguments come from the state, so an
 * approval cannot be transplanted onto a different call or a different target.
 */
async function settlePending(
    state: AgentState,
    decisions: AgentDecision[],
    ctx: ToolContext,
): Promise<{ results: ContentBlock[]; steps: AgentStep[] }> {
    const results: ContentBlock[] = [];
    const steps: AgentStep[] = [];
    const byId = new Map(decisions.map((d) => [d.id, d]));

    for (const action of state.pending) {
        const decision = byId.get(action.id);
        const tool = TOOLS_BY_NAME.get(action.tool);

        const refuse = (reason: string) => {
            results.push({ type: 'tool_result', tool_use_id: action.id, content: reason });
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
            refuse('The admin did not approve this. Nothing was done — do not try it again unless asked.');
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
        results.push({
            type: 'tool_result',
            tool_use_id: action.id,
            content: outcome.text,
            ...(outcome.ok ? {} : { is_error: true }),
        });
        steps.push({
            id: action.id,
            tool: action.tool,
            label: action.label,
            risk: action.risk,
            ok: outcome.ok,
            summary: outcome.summary,
        });
    }

    // Reads that ran alongside the gated calls and have been waiting for them.
    for (const [id, text] of Object.entries(state.done)) {
        results.push({ type: 'tool_result', tool_use_id: id, content: text });
    }

    return { results, steps };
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
    };
    const steps: AgentStep[] = [];

    if (state.pending.length > 0) {
        if (!opts.decisions || opts.decisions.length === 0) {
            throw new AgentUsageError(
                'There are actions waiting on an approval. Approve or reject them before sending another message.',
            );
        }
        const settled = await settlePending(state, opts.decisions, opts.ctx);
        state.messages.push({ role: 'user', content: settled.results });
        steps.push(...settled.steps);
        state.pending = [];
        state.done = {};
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
            messages: state.messages as ApiMessage[],
            tools: TOOL_DEFINITIONS,
            ...(opts.signal ? { signal: opts.signal } : {}),
        });

        state.messages.push({ role: 'assistant', content: result.content });
        const reply = textOf(result.content);
        const uses = toolUsesOf(result.content);

        if (uses.length === 0) {
            return { reply, steps, pending: [], state };
        }

        const gated = uses.filter((u) => {
            const tool = TOOLS_BY_NAME.get(u.name);
            return !tool || tool.risk !== 'read';
        });

        // All reads: run them and let the model carry on in the same request.
        if (gated.length === 0) {
            const results: ContentBlock[] = [];
            for (const use of uses) {
                const tool = TOOLS_BY_NAME.get(use.name)!;
                const outcome = await execute(tool, use.input, opts.ctx);
                results.push({
                    type: 'tool_result',
                    tool_use_id: use.id,
                    content: outcome.text,
                    ...(outcome.ok ? {} : { is_error: true }),
                });
                steps.push({
                    id: use.id,
                    tool: use.name,
                    label: tool.label(use.input),
                    risk: tool.risk,
                    ok: outcome.ok,
                    summary: outcome.summary,
                });
            }
            state.messages.push({ role: 'user', content: results });
            continue;
        }

        // Something needs approving. Run the reads in this batch, park their results, and build
        // a preview for each gated call from a fresh read of its target.
        for (const use of uses) {
            const tool = TOOLS_BY_NAME.get(use.name);
            if (!tool || tool.risk !== 'read') continue;
            const outcome = await execute(tool, use.input, opts.ctx);
            state.done[use.id] = outcome.text;
            steps.push({
                id: use.id,
                tool: use.name,
                label: tool.label(use.input),
                risk: tool.risk,
                ok: outcome.ok,
                summary: outcome.summary,
            });
        }

        const pending: PendingAction[] = [];
        for (const use of gated) {
            const tool = TOOLS_BY_NAME.get(use.name);
            if (!tool) {
                // The model invented a tool. Answer it as an error rather than stopping the turn.
                state.done[use.id] = serialise({
                    error: `There is no tool called "${use.name}".`,
                });
                steps.push({
                    id: use.id,
                    tool: use.name,
                    label: use.name,
                    risk: 'read',
                    ok: false,
                    summary: 'Unknown tool',
                });
                continue;
            }

            let preview;
            try {
                preview = tool.preview
                    ? await tool.preview(use.input, opts.ctx)
                    : { title: tool.label(use.input) };
            } catch (err) {
                console.error(`[admin-agent] preview for ${tool.name} failed:`, err);
                preview = {
                    title: tool.label(use.input),
                    warnings: ['The target could not be read, so this is unverified. Check it first.'],
                };
            }

            pending.push({
                id: use.id,
                tool: tool.name,
                label: tool.label(use.input),
                risk: tool.risk as 'write' | 'destructive',
                input: use.input,
                preview,
            });
        }

        // Every gated call turned out to be a bad name: nothing to approve, so keep going.
        if (pending.length === 0) {
            const results: ContentBlock[] = Object.entries(state.done).map(([id, text]) => ({
                type: 'tool_result',
                tool_use_id: id,
                content: text,
            }));
            state.messages.push({ role: 'user', content: results });
            state.done = {};
            continue;
        }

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
