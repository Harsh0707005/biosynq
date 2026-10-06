import { prisma } from '@/lib/prisma/db';
import { checkReadiness, runAutoGeneratePipeline } from '@/lib/ipd/autoGeneratePipeline';
import { runAdminIPDRegenerate } from '@/lib/ipd/adminRegenerate';
import {
    IPD_GENERATION_TIMEOUT_MINUTES,
    IPD_GENERATION_TIMEOUT_MS,
} from '@/lib/ipd/generationJobConfig';

export interface EnqueueResult {
    jobId: string;
    alreadyRunning: boolean;
}

const globalForIPDWorkers = globalThis as typeof globalThis & {
    ipdJobAbortControllers?: Map<string, AbortController>;
};
const activeJobAbortControllers =
    globalForIPDWorkers.ipdJobAbortControllers ??
    (globalForIPDWorkers.ipdJobAbortControllers = new Map<string, AbortController>());

class JobTimeoutError extends Error {
    constructor() {
        super(`Generation timed out after ${IPD_GENERATION_TIMEOUT_MINUTES} minutes and was cancelled`);
        this.name = 'JobTimeoutError';
    }
}

/** Races `promise` against `ms`; on timeout, aborts `controller` so any in-flight LLM requests are actually cancelled. */
function withTimeout<T>(promise: Promise<T>, ms: number, controller: AbortController): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            controller.abort();
            reject(new JobTimeoutError());
        }, ms);
        promise.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (err) => { clearTimeout(timer); reject(err); },
        );
    });
}

export async function enqueueIPDJob(params: {
    userId: string;
    ipdId?: string;
    triggeredBy: 'auto' | 'admin';
}): Promise<EnqueueResult> {
    const staleCutoff = new Date(Date.now() - IPD_GENERATION_TIMEOUT_MS);
    await prisma.iPDGenerationJob.updateMany({
        where: {
            userId: params.userId,
            status: { in: ['PENDING', 'PROCESSING'] },
            startedAt: { lt: staleCutoff },
        },
        data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: `Generation timed out after ${IPD_GENERATION_TIMEOUT_MINUTES} minutes and was cancelled`,
        },
    });

    const existing = await prisma.iPDGenerationJob.findFirst({
        where: { userId: params.userId, status: { in: ['PENDING', 'PROCESSING'] } },
        orderBy: { startedAt: 'desc' },
    });

    if (existing) {
        return { jobId: existing.id, alreadyRunning: true };
    }

    const job = await prisma.iPDGenerationJob.create({
        data: {
            userId: params.userId,
            ipdId: params.ipdId ?? null,
            status: 'PENDING',
            triggeredBy: params.triggeredBy,
        },
    });

    return { jobId: job.id, alreadyRunning: false };
}

export function dispatchIPDJob(jobId: string, userId: string, ipdId: string | undefined, triggeredBy: 'auto' | 'admin', provider: 'openai' | 'claude' = 'openai', skipReadiness = false): void {
    _processIPDJob(jobId, userId, ipdId, triggeredBy, provider, skipReadiness).catch(err => {
        console.error(`[IPDWorker] Unhandled job error job=${jobId}:`, err);
    });
}

export async function enqueueAndDispatch(params: {
    userId: string;
    ipdId?: string;
    triggeredBy: 'auto' | 'admin';
    provider?: 'openai' | 'claude';
    /**
     * Run the pipeline even though a plan already exists. The readiness check exists to stop a
     * plan being built twice from the same answers; a second half of the questionnaire is new
     * answers, and the whole point is to build it again.
     */
    skipReadiness?: boolean;
}): Promise<EnqueueResult> {
    const result = await enqueueIPDJob(params);
    if (!result.alreadyRunning) {
        dispatchIPDJob(
            result.jobId,
            params.userId,
            params.ipdId,
            params.triggeredBy,
            params.provider ?? 'openai',
            params.skipReadiness ?? false,
        );
    }
    return result;
}

async function _processIPDJob(jobId: string, userId: string, ipdId: string | undefined, triggeredBy: 'auto' | 'admin', provider: 'openai' | 'claude' = 'openai', skipReadiness = false): Promise<void> {
    const abortController = new AbortController();
    activeJobAbortControllers.set(jobId, abortController);

    let claimed;
    try {
        claimed = await prisma.iPDGenerationJob.updateMany({
            where: { id: jobId, status: 'PENDING' },
            data: { status: 'PROCESSING' },
        });
    } catch (err) {
        activeJobAbortControllers.delete(jobId);
        throw err;
    }
    if (claimed.count === 0) {
        activeJobAbortControllers.delete(jobId);
        return;
    }

    try {
        await withTimeout(
            (async () => {
                if (triggeredBy === 'auto') {
                    const { ready } = skipReadiness ? { ready: true } : await checkReadiness(userId);
                    if (!ready) {
                        await prisma.iPDGenerationJob.updateMany({
                            where: { id: jobId, status: 'PROCESSING' },
                            data: { status: 'DONE', completedAt: new Date() },
                        });
                        return;
                    }

                    const result = await runAutoGeneratePipeline(userId, abortController.signal);
                    await prisma.iPDGenerationJob.updateMany({
                        where: { id: jobId, status: 'PROCESSING' },
                        data: {
                            status: result.success ? 'DONE' : 'FAILED',
                            completedAt: new Date(),
                            ipdId: result.ipdId ?? null,
                            error: result.error ?? null,
                        },
                    });
                } else if (triggeredBy === 'admin' && ipdId) {
                    const result = await runAdminIPDRegenerate(ipdId, provider, abortController.signal);
                    await prisma.iPDGenerationJob.updateMany({
                        where: { id: jobId, status: 'PROCESSING' },
                        data: {
                            status: result.success ? 'DONE' : 'FAILED',
                            completedAt: new Date(),
                            ipdId: result.ipdId ?? ipdId,
                            error: result.error ?? null,
                        },
                    });
                } else {
                    await prisma.iPDGenerationJob.updateMany({
                        where: { id: jobId, status: 'PROCESSING' },
                        data: { status: 'FAILED', completedAt: new Date(), error: 'Invalid job params' },
                    });
                }
            })(),
            IPD_GENERATION_TIMEOUT_MS,
            abortController,
        );
    } catch (err) {
        const timedOut = err instanceof JobTimeoutError;
        const cancelled = abortController.signal.aborted && !timedOut;
        console.error(`[IPDWorker] Job ${jobId} ${timedOut ? 'timed out' : 'failed'}:`, err);
        await prisma.iPDGenerationJob.updateMany({
            where: { id: jobId, status: 'PROCESSING' },
            data: {
                status: 'FAILED',
                completedAt: new Date(),
                error: timedOut
                    ? err.message
                    : cancelled
                      ? 'Generation stopped by admin'
                      : String(err),
            },
        });
    } finally {
        if (activeJobAbortControllers.get(jobId) === abortController) {
            activeJobAbortControllers.delete(jobId);
        }
    }

    await rerunIfNewerAnswers(jobId, userId);
}

/**
 * Answers that arrived while a plan was being built.
 *
 * Finishing the second half of the questionnaire queues a regeneration, but only one job runs per
 * person at a time, so if the first half's plan was still being built the request found a job
 * already running and was dropped. The plan was then built from half the answers, or failed, and
 * nothing ever came back for the rest. When a job ends, anything scored after it began is run again.
 * The new job starts after that assessment, so this cannot loop.
 */
async function rerunIfNewerAnswers(jobId: string, userId: string): Promise<void> {
    try {
        const job = await prisma.iPDGenerationJob.findUnique({
            where: { id: jobId },
            select: { startedAt: true },
        });
        if (!job) return;
        const newer = await prisma.userAssessment.findFirst({
            where: { userId, createdAt: { gt: job.startedAt } },
            select: { id: true },
        });
        if (!newer) return;
        console.log(`[IPDWorker] Answers arrived while job ${jobId} was running — building the plan again for user ${userId.slice(-8)}`);
        await enqueueAndDispatch({ userId, triggeredBy: 'auto', skipReadiness: true });
    } catch (err) {
        console.error('[IPDWorker] could not re-run for newer answers:', err);
    }
}

/** Best-effort immediate cancellation for a job running in this server process. */
export function abortIPDJob(jobId: string): boolean {
    const controller = activeJobAbortControllers.get(jobId);
    if (!controller) return false;
    controller.abort();
    return true;
}

export async function getActiveJobForUser(userId: string) {
    return prisma.iPDGenerationJob.findFirst({
        where: { userId, status: { in: ['PENDING', 'PROCESSING'] } },
        orderBy: { startedAt: 'desc' },
    });
}

export async function getActiveJobForIPD(ipdId: string) {
    return prisma.iPDGenerationJob.findFirst({
        where: { ipdId, status: { in: ['PENDING', 'PROCESSING'] } },
        orderBy: { startedAt: 'desc' },
    });
}
