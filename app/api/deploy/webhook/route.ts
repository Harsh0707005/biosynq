import { createHmac, timingSafeEqual } from 'crypto';
import { spawn } from 'child_process';
import { NextRequest, NextResponse } from 'next/server';

/** GitHub push → main only; verify with repo Webhook secret. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEPLOY_REF = 'refs/heads/main';

/** GitHub can send JSON as raw body or as URL-encoded `payload=...` (repo webhook setting). */
function parseGitHubPushPayload(rawBody: string, contentType: string | null): { ref?: string } {
    const ct = (contentType ?? '').toLowerCase();
    const trimmed = rawBody.trimStart();
    if (ct.includes('application/x-www-form-urlencoded') || trimmed.startsWith('payload=')) {
        const params = new URLSearchParams(rawBody);
        const encoded = params.get('payload');
        if (!encoded) {
            throw new SyntaxError('Missing payload in form-encoded webhook body');
        }
        return JSON.parse(encoded) as { ref?: string };
    }
    const withoutBom = trimmed.startsWith('\ufeff') ? trimmed.slice(1) : rawBody;
    return JSON.parse(withoutBom) as { ref?: string };
}

function verifyGitHubSignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
    if (!signatureHeader?.startsWith('sha256=')) {
        return false;
    }
    const receivedHex = signatureHeader.slice('sha256='.length);
    const expectedHex = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    try {
        const a = Buffer.from(expectedHex, 'hex');
        const b = Buffer.from(receivedHex, 'hex');
        return a.length === b.length && timingSafeEqual(a, b);
    } catch {
        return false;
    }
}

export async function POST(request: NextRequest) {
    const secret = process.env.GITHUB_DEPLOY_WEBHOOK_SECRET;
    if (!secret) {
        return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 });
    }

    const rawBody = await request.text();
    const signature = request.headers.get('x-hub-signature-256');
    if (!verifyGitHubSignature(rawBody, signature, secret)) {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    const event = request.headers.get('x-github-event');
    if (event !== 'push') {
        return NextResponse.json({ ok: true, ignored: true });
    }

    let payload: { ref?: string };
    try {
        payload = parseGitHubPushPayload(rawBody, request.headers.get('content-type'));
    } catch {
        return NextResponse.json(
            { error: 'Invalid webhook payload (use Content-Type application/json, or form payload= JSON)' },
            { status: 400 },
        );
    }

    if (payload.ref !== DEPLOY_REF) {
        return NextResponse.json({ ok: true, ignored: true });
    }

    const scriptPath = process.env.DEPLOY_SCRIPT_PATH ?? '/home/ubuntu/uveraa/deploy.sh';
    const child = spawn('bash', [scriptPath], {
        detached: true,
        stdio: 'ignore',
        env: process.env,
    });
    child.unref();

    return NextResponse.json({ ok: true, queued: true });
}
