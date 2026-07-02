import { prisma } from '@/lib/prisma/db';
import { checkReadiness, runAutoGeneratePipeline } from '@/lib/ipd/autoGeneratePipeline';
import { runAdminIPDRegenerate } from '@/lib/ipd/adminRegenerate';

export interface EnqueueResult {
    jobId: string;
    alreadyRunning: boolean;
}

const JOB_TIMEOUT_MS = 15 * 60 * 1000;

class JobTimeoutError extends Error {
    constructor(ms: number) {
        super(`Generation timed out after ${Math.round(ms / 1000)}s and was cancelled`);
        this.name = 'JobTimeoutError';
    }
}

/** Races `promise` against `ms`; on timeout, aborts `controller` so any in-flight LLM requests are actually cancelled. */
function withTimeout<T>(promise: Promise<T>, ms: number, controller: AbortController): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            controller.abort();
            reject(new JobTimeoutError(ms));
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

export function dispatchIPDJob(jobId: string, userId: string, ipdId: string | undefined, triggeredBy: 'auto' | 'admin', provider: 'openai' | 'claude' = 'openai'): void {
    _processIPDJob(jobId, userId, ipdId, triggeredBy, provider).catch(err => {
        console.error(`[IPDWorker] Unhandled job error job=${jobId}:`, err);
    });
}

export async function enqueueAndDispatch(params: {
    userId: string;
    ipdId?: string;
    triggeredBy: 'auto' | 'admin';
    provider?: 'openai' | 'claude';
}): Promise<EnqueueResult> {
    const result = await enqueueIPDJob(params);
    if (!result.alreadyRunning) {
        dispatchIPDJob(result.jobId, params.userId, params.ipdId, params.triggeredBy, params.provider ?? 'openai');
    }
    return result;
}

async function _processIPDJob(jobId: string, userId: string, ipdId: string | undefined, triggeredBy: 'auto' | 'admin', provider: 'openai' | 'claude' = 'openai'): Promise<void> {
    await prisma.iPDGenerationJob.update({
        where: { id: jobId },
        data: { status: 'PROCESSING' },
    });

    const abortController = new AbortController();
    try {
        await withTimeout(
            (async () => {
                if (triggeredBy === 'auto') {
                    const { ready } = await checkReadiness(userId);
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
            JOB_TIMEOUT_MS,
            abortController,
        );
    } catch (err) {
        const timedOut = err instanceof JobTimeoutError;
        console.error(`[IPDWorker] Job ${jobId} ${timedOut ? 'timed out' : 'failed'}:`, err);
        await prisma.iPDGenerationJob.updateMany({
            where: { id: jobId, status: 'PROCESSING' },
            data: { status: 'FAILED', completedAt: new Date(), error: timedOut ? err.message : String(err) },
        });
    }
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
