import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const already = await prisma.bloodReport.findFirst({
            where: {
                userId: session.userId,
                OR: [{ reportType: 'uploaded' }, { reportType: 'thyrocare' }],
            },
        });
        if (already) {
            return NextResponse.json(
                { error: 'You already have a blood test upload or booking on file.' },
                { status: 409 },
            );
        }

        const formData = await req.formData();
        const file = formData.get('file');

        if (!file) {
            return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
        }

        // In a real app, upload to S3 here.
        // For mock/dev, we just simulate a URL.
        const mockFileUrl = `https://mock-storage.com/reports/${session.userId}/${(file as File).name}`;

        // Create BloodReport record
        const report = await prisma.bloodReport.create({
            data: {
                userId: session.userId,
                reportType: 'uploaded',
                fileUrl: mockFileUrl,
                status: 'uploaded',
            },
        });

        return NextResponse.json({
            success: true,
            reportId: report.id,
            fileUrl: mockFileUrl,
        });

    } catch (error) {
        console.error('Upload Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
