import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

async function getIpdUser(id: string) {
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        select: { userId: true, user: { select: { name: true } } },
    });
    return ipd ? { userId: ipd.userId, name: ipd.user?.name } : null;
}

// GET — download the stored user health report HTML as an attachment
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const ipdUser = await getIpdUser(id);
    if (!ipdUser) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    const report = await prisma.healthReport.findFirst({
        where: { userId: ipdUser.userId },
        orderBy: { createdAt: 'desc' },
        select: { nutrientPlan: true },
    });

    const np = report?.nutrientPlan as Record<string, any> | null;
    let htmlContent = np?.userReport?.htmlContent as string | undefined;
    const templateVersion = np?.userReport?.templateVersion as number | undefined;

    if (htmlContent && (templateVersion ?? 1) < 4) htmlContent = undefined;

    if (!htmlContent) {
        return NextResponse.json({ error: 'No user health report generated yet' }, { status: 404 });
    }

    const safeName = (ipdUser.name ?? 'User').replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_');

    return new NextResponse(htmlContent, {
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="Uveraa_Health_Report_${safeName}.html"`,
        },
    });
}
