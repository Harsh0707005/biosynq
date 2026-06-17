import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { getPresignedDownloadUrl, isStoredS3Key } from '@/lib/storage/s3';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

const REPORT_LINK_TTL = 7 * 24 * 3600; // 7 days

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(
    _req: NextRequest,
    { params }: { params: Promise<{ reportId: string }> },
) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { reportId } = await params;

    const report = await prisma.bloodReport.findUnique({
        where: { id: reportId },
        select: {
            id: true,
            fileUrl: true,
            user: { select: { name: true, phoneNumber: true, whatsappNumber: true } },
        },
    });
    if (!report) {
        return NextResponse.json({ error: 'Blood report not found' }, { status: 404 });
    }
    if (!report.fileUrl) {
        return NextResponse.json({ error: 'No report file uploaded yet' }, { status: 400 });
    }

    const phone = report.user.phoneNumber || report.user.whatsappNumber;
    if (!phone) {
        return NextResponse.json({ error: 'User has no phone number on file' }, { status: 400 });
    }

    let downloadUrl: string;
    if (isStoredS3Key(report.fileUrl)) {
        downloadUrl = await getPresignedDownloadUrl(report.fileUrl, REPORT_LINK_TTL);
    } else {
        downloadUrl = report.fileUrl;
    }

    const name = report.user.name?.split(' ')[0] || 'there';
    const candidates = buildPhoneCandidates(phone);
    const waPhone = candidates[0];

    await sendWhatsAppTextMessage(
        waPhone,
        `🩸 ${name}, your Thyrocare blood report is ready.\n\n` +
        `📄 Download your report here:\n${downloadUrl}\n\n` +
        `(Link valid for 7 days)\n\n` +
        `Our clinical team is reviewing your results — your personalised supplement plan will be ready within 24 hours. 👨‍⚕️`,
        true,
    );

    return NextResponse.json({ success: true });
}
