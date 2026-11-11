/**
 * The admin agent: the admin panel's operations, driven by a sentence instead of by clicking.
 *
 * The one rule the whole design follows is that a tool never reimplements an operation. Every
 * write goes out through the same admin API route the panel's own buttons post to, so the
 * transition rules, the change log, the customer email, the doctor's WhatsApp notification and
 * dev safe mode all happen exactly as they do when a person clicks. A second implementation of
 * "release this plan to the user" would drift from the first within a month, and the copy that
 * drifted would be the one with no UI to notice it.
 *
 * Reads are the exception: a handful run on Prisma directly, because the panel has no endpoint
 * that answers "tell me about this person" in one compact shape, and feeding a model the 29 kB
 * `clinicalEvaluation` blob to answer "what state is her plan in" is wasteful.
 */

export type ToolRisk =
    /** Reads nothing but reads. Runs without asking. */
    | 'read'
    /** Changes our records, or sends something to a customer. Needs an explicit approval. */
    | 'write'
    /** Removes data, or cannot be undone. Needs approval plus the exact phrase retyped. */
    | 'destructive';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface AdminApiResult {
    status: number;
    ok: boolean;
    body: unknown;
}

export interface ToolContext {
    /** Calls an admin API route as the signed-in admin, over the loopback interface. */
    api(
        method: HttpMethod,
        path: string,
        opts?: { query?: Record<string, unknown>; body?: unknown },
    ): Promise<AdminApiResult>;
}

/**
 * What the admin is shown before they approve an action.
 *
 * Built from a live read, not from the model's own account of what it is about to do — the
 * point of the confirmation is to show the admin the real target, so a wrong id or a
 * misunderstood name is visible before anything happens rather than after.
 */
export interface ActionPreview {
    /** One line: the operation and who it lands on. */
    title: string;
    /** Supporting facts read from the database just now. */
    detail?: string;
    /** Consequences worth stopping for — money, a message to a customer, irreversibility. */
    warnings?: string[];
    /** Destructive only: the exact text the admin has to retype to proceed. */
    phrase?: string;
}

export interface AgentTool<I = Record<string, unknown>> {
    name: string;
    /** Sidebar area this belongs to, used to group the capability list. */
    group: string;
    risk: ToolRisk;
    /** Shown to the model. Says what it does and when to reach for it. */
    description: string;
    schema: {
        type: 'object';
        properties: Record<string, unknown>;
        required?: string[];
        additionalProperties?: boolean;
    };
    /** Short human label for the step list, e.g. "Release plan to user". */
    label(input: I): string;
    /** Write and destructive tools only. Reads the real target so the admin sees it. */
    preview?(input: I, ctx: ToolContext): Promise<ActionPreview>;
    run(input: I, ctx: ToolContext): Promise<unknown>;
}

/** A tool call the model made and the agent carried out. */
export interface AgentStep {
    id: string;
    tool: string;
    label: string;
    risk: ToolRisk;
    ok: boolean;
    /** Compact outcome line for the transcript. */
    summary: string;
}

/** A tool call the model made that is waiting on the admin. */
export interface PendingAction {
    /** The Anthropic tool_use id. Ties the approval back to the exact call. */
    id: string;
    tool: string;
    label: string;
    risk: Exclude<ToolRisk, 'read'>;
    input: Record<string, unknown>;
    preview: ActionPreview;
}

export interface AgentDecision {
    id: string;
    approve: boolean;
    /** Destructive only: what the admin typed. Must equal `preview.phrase`. */
    confirmText?: string;
}
