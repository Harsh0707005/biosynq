import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    MESSAGE_TYPES,
    type MessageChannel,
    type MessageType,
    normalizeRecipientKey,
} from '@/lib/messaging/messagePreferences';

function pickPrefs(row: {
    orderLifecycle: boolean;
    bloodTest: boolean;
    medicineReminder: boolean;
    ipd: boolean;
    ops: boolean;
    adminAlert: boolean;
}) {
    return {
        orderLifecycle: row.orderLifecycle,
        bloodTest: row.bloodTest,
        medicineReminder: row.medicineReminder,
        ipd: row.ipd,
        ops: row.ops,
        adminAlert: row.adminAlert,
    };
}

function coercePrefs(raw: unknown): Record<MessageType, boolean> {
    const prefs = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const result = {} as Record<MessageType, boolean>;
    for (const key of MESSAGE_TYPES) {
        result[key] = typeof prefs[key] === 'boolean' ? (prefs[key] as boolean) : true;
    }
    return result;
}

function validateRecipient(
    recipient: unknown,
    channel: MessageChannel,
): { ok: true; recipient: string } | { ok: false } {
    if (typeof recipient !== 'string' || !recipient.trim()) {
        return { ok: false };
    }
    if (channel === 'email') {
        const email = recipient.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return { ok: false };
        }
        return { ok: true, recipient: normalizeRecipientKey(email, 'email') };
    }
    const key = normalizeRecipientKey(recipient, 'whatsapp');
    if (!/^\+91\d{10}$/.test(key)) {
        return { ok: false };
    }
    return { ok: true, recipient: key };
}

export async function GET() {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rows = await prisma.recipientMessagePreference.findMany({
        orderBy: [{ recipient: 'asc' }, { channel: 'asc' }],
    });

    return NextResponse.json({
        preferences: rows.map((row) => ({
            recipient: row.recipient,
            channel: row.channel,
            prefs: pickPrefs(row),
        })),
    });
}

export async function PUT(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const channel = body.channel;
    if (channel !== 'whatsapp' && channel !== 'email') {
        return NextResponse.json({ error: 'Invalid channel' }, { status: 400 });
    }

    const validated = validateRecipient(body.recipient, channel);
    if (!validated.ok) {
        return NextResponse.json({ error: 'Invalid recipient' }, { status: 400 });
    }

    const prefs = coercePrefs(body.prefs);

    const row = await prisma.recipientMessagePreference.upsert({
        where: {
            recipient_channel: {
                recipient: validated.recipient,
                channel,
            },
        },
        create: {
            recipient: validated.recipient,
            channel,
            ...prefs,
        },
        update: {
            ...prefs,
        },
    });

    return NextResponse.json({
        preference: {
            recipient: row.recipient,
            channel: row.channel,
            prefs: pickPrefs(row),
        },
    });
}
