import { NextRequest, NextResponse } from 'next/server';
import { sendWhatsAppMessage } from '@/lib/whatsapp/sendWhatsapp';

export async function POST(req: NextRequest) {
    try {
        const { phoneNumber, reportLink, userName } = await req.json();

        if (!phoneNumber) {
            return NextResponse.json({ error: 'Phone number required' }, { status: 400 });
        }

        // Example template usage: 'report_generated' with variables [userName, reportLink]
        const result = await sendWhatsAppMessage(
            phoneNumber,
            'report_generated',
            [userName || 'User', reportLink || 'https://mediportal.com/dashboard']
        );

        return NextResponse.json(result);

    } catch (error) {
        return NextResponse.json({ error: 'Internal Error' }, { status: 500 });
    }
}
