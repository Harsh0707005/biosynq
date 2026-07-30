import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';

function asStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string');
}

function normalizeEmails(raw: unknown): { ok: true; emails: string[] } | { ok: false; error: string } {
    const list = asStringArray(raw).map((e) => e.trim().toLowerCase()).filter(Boolean);
    const unique = [...new Set(list)];
    for (const email of unique) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return { ok: false, error: `Invalid email: ${email}` };
        }
    }
    return { ok: true, emails: unique };
}

/** Accept 10-digit Indian mobiles; store as +91XXXXXXXXXX. */
function normalizePhones(raw: unknown): { ok: true; phones: string[] } | { ok: false; error: string } {
    const list = asStringArray(raw);
    const phones: string[] = [];
    for (const entry of list) {
        const digits = entry.replace(/\D/g, '');
        const ten =
            digits.length === 12 && digits.startsWith('91')
                ? digits.slice(2)
                : digits.length === 10
                  ? digits
                  : null;
        if (!ten || !/^\d{10}$/.test(ten)) {
            return { ok: false, error: `Phone must be a 10-digit Indian number: ${entry}` };
        }
        phones.push(`+91${ten}`);
    }
    return { ok: true, phones: [...new Set(phones)] };
}

export async function GET() {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const settings = await prisma.adminNotificationSettings.findUnique({
        where: { id: 'singleton' },
    });

    return NextResponse.json({
        settings: {
            emails: asStringArray(settings?.emails),
            phones: asStringArray(settings?.phones).map((p) => p.replace(/^\+91/, '')),
            updatedAt: settings?.updatedAt ?? null,
        },
    });
}

export async function PUT(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const emailsResult = normalizeEmails(body.emails);
    if (!emailsResult.ok) {
        return NextResponse.json({ error: emailsResult.error }, { status: 400 });
    }
    const phonesResult = normalizePhones(body.phones);
    if (!phonesResult.ok) {
        return NextResponse.json({ error: phonesResult.error }, { status: 400 });
    }

    const settings = await prisma.adminNotificationSettings.upsert({
        where: { id: 'singleton' },
        create: {
            id: 'singleton',
            emails: emailsResult.emails,
            phones: phonesResult.phones,
        },
        update: {
            emails: emailsResult.emails,
            phones: phonesResult.phones,
        },
    });

    return NextResponse.json({
        success: true,
        settings: {
            emails: asStringArray(settings.emails),
            phones: asStringArray(settings.phones).map((p) => p.replace(/^\+91/, '')),
            updatedAt: settings.updatedAt,
        },
    });
}
