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
                await prisma.iPDGenerationJob.update({
                    where: { id: jobId },
                    data: { status: 'DONE', completedAt: new Date() },
                });
                return;
            }

            const result = await runAutoGeneratePipeline(userId);
            await prisma.iPDGenerationJob.update({
                where: { id: jobId },
                data: {
                    status: result.success ? 'DONE' : 'FAILED',
                    completedAt: new Date(),
                    ipdId: result.ipdId ?? null,
                    error: result.error ?? null,
                },
            });
        } else if (triggeredBy === 'admin' && ipdId) {
            const result = await runAdminIPDRegenerate(ipdId, provider);
            await prisma.iPDGenerationJob.update({
                where: { id: jobId },
                data: {
                    status: result.success ? 'DONE' : 'FAILED',
                    completedAt: new Date(),
                    ipdId: result.ipdId ?? ipdId,
                    error: result.error ?? null,
                },
            });
        } else {
            await prisma.iPDGenerationJob.update({
                where: { id: jobId },
                data: { status: 'FAILED', completedAt: new Date(), error: 'Invalid job params' },
            });
        }
    } catch (err) {
        console.error(`[IPDWorker] Job ${jobId} failed:`, err);
        await prisma.iPDGenerationJob.update({
            where: { id: jobId },
            data: { status: 'FAILED', completedAt: new Date(), error: String(err) },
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
