import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { validatePlanContactDetails } from '@/lib/plan/contactDetails';

/**
 * The email and address collected on the plan page, so later forms can start from them.
 * Both are editable wherever they are reused; this is only the last thing the person told us.
 */
export async function GET() {
    const session = await getSession();
    if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
            email: true,
            addressLine: true,
            addressCity: true,
            addressState: true,
            addressPincode: true,
        },
    });
    return NextResponse.json({
        email: user?.email ?? '',
        address: user?.addressLine ?? '',
        city: user?.addressCity ?? '',
        state: user?.addressState ?? '',
        pincode: user?.addressPincode ?? '',
    });
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await req.json().catch(() => ({}));
        const details = {
            email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
            address: typeof body.address === 'string' ? body.address.trim() : '',
            city: typeof body.city === 'string' ? body.city.trim() : '',
            state: typeof body.state === 'string' ? body.state.trim() : '',
            pincode: typeof body.pincode === 'string' ? body.pincode.trim() : '',
        };
        const problem = validatePlanContactDetails(details);
        if (problem) return NextResponse.json({ error: problem }, { status: 400 });

        await prisma.user.update({
            where: { id: session.userId },
            data: {
                email: details.email,
                addressLine: details.address,
                addressCity: details.city,
                addressState: details.state,
                addressPincode: details.pincode,
            },
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('[plan/profile]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
