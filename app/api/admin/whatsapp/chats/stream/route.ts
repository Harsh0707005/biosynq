import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { subscribeWhatsAppEvents, WhatsAppRealtimeEvent } from '@/lib/whatsapp/realtime';

export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(encoder.encode(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`));

            const onEvent = (event: WhatsAppRealtimeEvent) => {
                controller.enqueue(encoder.encode(`event: message\ndata: ${JSON.stringify(event)}\n\n`));
            };

            unsubscribe = subscribeWhatsAppEvents(onEvent);

            const heartbeat = setInterval(() => {
                controller.enqueue(encoder.encode(`event: ping\ndata: ${Date.now()}\n\n`));
            }, 15000);

            const originalUnsubscribe = unsubscribe;
            unsubscribe = () => {
                clearInterval(heartbeat);
                originalUnsubscribe();
            };
        },
        cancel() {
            if (unsubscribe) unsubscribe();
        },
    });

    return new NextResponse(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
        },
    });
}
