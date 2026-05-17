import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { saveIPDAsNewVersion } from '@/lib/ipd/saveIPDAsNewVersion';
import type { IPDSection } from '@/lib/ipd/generateIPD';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;

    let body: {
        sections?: IPDSection[];
        stack?: { mandatory?: unknown[]; optional?: unknown[] };
        pricing?: Record<string, unknown>;
        summary?: string;
        lastUserMessage?: string;
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const sections = Array.isArray(body.sections) ? body.sections : [];
    if (!sections.length) {
        return NextResponse.json({ error: 'sections is required' }, { status: 400 });
    }

    const stack =
        body.stack && (Array.isArray(body.stack.mandatory) || Array.isArray(body.stack.optional))
            ? {
                  mandatory: Array.isArray(body.stack.mandatory) ? body.stack.mandatory : [],
                  optional: Array.isArray(body.stack.optional) ? body.stack.optional : [],
              }
            : undefined;

    const result = await saveIPDAsNewVersion({
        sourceIpdId: id,
        sections,
        stack,
        pricing: body.pricing && typeof body.pricing === 'object' ? body.pricing : undefined,
        summary: typeof body.summary === 'string' ? body.summary : undefined,
        lastUserMessage: typeof body.lastUserMessage === 'string' ? body.lastUserMessage : undefined,
    });

    if (!result.success) {
        return NextResponse.json({ error: result.error ?? 'Save failed' }, { status: 400 });
    }

    return NextResponse.json({
        ipdId: result.ipdId,
        version: result.version,
        sectionCount: result.sectionCount,
    });
}
