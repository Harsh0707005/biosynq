import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { confirmKitForUser } from '@/lib/plan/kitConfirmation';

/**
 * The person has seen what the doctor chose and said yes, and told us where to send it.
 *
 * No money changes hands here: the ₹2,000 package already covered this kit. What this does is
 * put the approved stack and the delivery address onto the order they already paid, which is
 * what ops needs to pack and ship it. The same confirmation can be given from WhatsApp.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
        const result = await confirmKitForUser(
            session.userId,
            {
                name: text(body.name),
                phone: text(body.phone),
                address: text(body.address),
                city: text(body.city),
                state: text(body.state),
                pincode: text(body.pincode),
            },
            Array.isArray(body.selectedOptionalSkuCodes)
                ? body.selectedOptionalSkuCodes.filter((c: unknown): c is string => typeof c === 'string')
                : [],
        );

        if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json(
            result.alreadyConfirmed
                ? { success: true, alreadyConfirmed: true, orderId: result.orderId }
                : { success: true, orderId: result.orderId },
        );
    } catch (error) {
        console.error('[kit/confirm]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
