import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { buildUserHealthReportPdf } from '@/lib/ipd/buildUserHealthReportPdf';

export async function GET(_req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const pdf = await buildUserHealthReportPdf(session.userId);
        if (!pdf) {
            return NextResponse.json({ error: 'Report not found' }, { status: 404 });
        }

        return new NextResponse(new Uint8Array(pdf.bytes), {
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="${pdf.filename}"`,
            },
        });
    } catch (error) {
        console.error('Error generating PDF:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
