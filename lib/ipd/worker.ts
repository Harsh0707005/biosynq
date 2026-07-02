import { prisma } from '@/lib/prisma/db';
import { checkReadiness, runAutoGeneratePipeline } from '@/lib/ipd/autoGeneratePipeline';
import { runAdminIPDRegenerate } from '@/lib/ipd/adminRegenerate';

export interface EnqueueResult {
    jobId: string;
    alreadyRunning: boolean;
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

    try {
        if (triggeredBy === 'auto') {
            const { ready } = await checkReadiness(userId);
            if (!ready) {
                await finalizeJob(jobId, { status: 'DONE', completedAt: new Date() });
                return;
            }

            const result = await runAutoGeneratePipeline(userId);
            await finalizeJob(jobId, {
                status: result.success ? 'DONE' : 'FAILED',
                completedAt: new Date(),
                ipdId: result.ipdId ?? null,
                error: result.error ?? null,
            });
        } else if (triggeredBy === 'admin' && ipdId) {
            const result = await runAdminIPDRegenerate(ipdId, provider);
            await finalizeJob(jobId, {
                status: result.success ? 'DONE' : 'FAILED',
                completedAt: new Date(),
                ipdId: result.ipdId ?? ipdId,
                error: result.error ?? null,
            });
        } else {
            await finalizeJob(jobId, { status: 'FAILED', completedAt: new Date(), error: 'Invalid job params' });
        }
    } catch (err) {
        console.error(`[IPDWorker] Job ${jobId} failed:`, err);
        await finalizeJob(jobId, { status: 'FAILED', completedAt: new Date(), error: String(err) });
    }
}

// Only writes the final status if the job is still PROCESSING — if it was
// cancelled in the meantime (status flipped to FAILED via the stop endpoint),
// this leaves the cancellation in place instead of clobbering it.
async function finalizeJob(jobId: string, data: {
    status: 'DONE' | 'FAILED';
    completedAt: Date;
    ipdId?: string | null;
    error?: string | null;
}): Promise<void> {
    await prisma.iPDGenerationJob.updateMany({
        where: { id: jobId, status: 'PROCESSING' },
        data,
    });
}

export async function cancelActiveJobForIPD(ipdId: string): Promise<boolean> {
    const job = await getActiveJobForIPD(ipdId);
    if (!job) return false;
    await prisma.iPDGenerationJob.updateMany({
        where: { id: job.id, status: { in: ['PENDING', 'PROCESSING'] } },
        data: { status: 'FAILED', completedAt: new Date(), error: 'Cancelled by admin' },
    });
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
