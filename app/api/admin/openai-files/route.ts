import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';
const OPENAI_FILES_URL = 'https://api.openai.com/v1/files?limit=100';

interface OpenAiFile {
    id: string;
    filename: string;
    bytes: number;
    created_at: number;
    purpose: string;
    status?: string;
}

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

function formatOpenAiErrorStatus(status: number): string {
    if (status === 401) return 'Invalid OpenAI API key';
    if (status === 429) return 'OpenAI rate limit reached';
    if (status >= 500) return 'OpenAI server error';
    return 'OpenAI request failed';
}

export async function GET() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: 'OPENAI_API_KEY is not configured' }, { status: 500 });
    }

    try {
        const files: OpenAiFile[] = [];
        let hasMore = true;
        let after: string | null = null;

        while (hasMore) {
            const url = after ? `${OPENAI_FILES_URL}&after=${encodeURIComponent(after)}` : OPENAI_FILES_URL;
            const response = await fetch(url, {
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                },
                cache: 'no-store',
            });

            if (!response.ok) {
                const details = await response.text();
                return NextResponse.json(
                    { error: formatOpenAiErrorStatus(response.status), details },
                    { status: 502 },
                );
            }

            const payload = await response.json() as { data?: OpenAiFile[]; has_more?: boolean };
            const chunk = payload.data ?? [];
            files.push(...chunk);

            hasMore = Boolean(payload.has_more) && chunk.length > 0;
            after = hasMore ? chunk[chunk.length - 1]?.id ?? null : null;
        }

        files.sort((a, b) => b.created_at - a.created_at);
        return NextResponse.json({ files, total: files.length });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        return NextResponse.json({ error: 'Failed to fetch files', details: message }, { status: 500 });
    }
}
