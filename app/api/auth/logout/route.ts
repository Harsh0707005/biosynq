import { NextRequest, NextResponse } from 'next/server';
import { deleteSession } from '@/lib/session';

export async function POST(request: NextRequest) {
    try {
        const sessionToken = request.cookies.get('session_token')?.value;

        if (sessionToken) {
            await deleteSession(sessionToken);
        }

        const response = NextResponse.json({ success: true });

        // Clear session cookie
        response.cookies.delete('session_token');

        return response;
    } catch (error: any) {
        console.error('Error in logout:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}
