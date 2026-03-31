import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import type { PreliminaryLlmPackStored } from '@/lib/assessment/preliminaryLlmPack';

export async function mergePreliminaryLlmPack(
  assessmentId: string,
  partial: Partial<PreliminaryLlmPackStored>,
): Promise<void> {
  const row = await prisma.userAssessment.findUnique({
    where: { id: assessmentId },
    select: { preliminaryLlmPack: true },
  });
  const existing = (row?.preliminaryLlmPack ?? {}) as PreliminaryLlmPackStored;
  const next: PreliminaryLlmPackStored = {
    short: partial.short !== undefined ? partial.short : existing.short,
    detailed: partial.detailed !== undefined ? partial.detailed : existing.detailed,
  };
  await prisma.userAssessment.update({
    where: { id: assessmentId },
    data: { preliminaryLlmPack: next as Prisma.InputJsonValue },
  });
}
