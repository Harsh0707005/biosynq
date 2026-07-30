import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma/db';

/**
 * Stable admin entry point for a patient whose IPD id isn't known yet — used as the
 * CTA target in admin notifications sent before/around IPD generation. Resolves to the
 * patient's newest IPD, or falls back to the IPD list when none exists yet.
 */
export default async function AdminIpdByUserPage({
    params,
}: {
    params: Promise<{ userId: string }>;
}) {
    const { userId } = await params;

    const ipd = await prisma.iPD.findFirst({
        where: { userId },
        orderBy: [{ version: 'desc' }, { createdAt: 'desc' }],
        select: { id: true },
    });

    redirect(ipd ? `/admin/ipds/${ipd.id}` : '/admin/ipds');
}
