import { createHmac, timingSafeEqual } from 'crypto';
import { closeSync, mkdirSync, openSync, writeSync } from 'fs';
import { dirname, isAbsolute, resolve } from 'path';
import { spawn } from 'child_process';
import { NextRequest, NextResponse } from 'next/server';
import { logAppError, resetAppErrorLogFile } from '@/lib/logging/appErrorLog';

const LOG_PREFIX = '[deploy-webhook]';

function deployLog(message: string, meta?: Record<string, string | undefined>) {
    const extra = meta ? ` ${JSON.stringify(meta)}` : '';
    console.error(`${LOG_PREFIX} ${message}${extra}`);
}

/** Optional path for deploy.sh stdout/stderr. File is truncated on each deploy, then script output is written. */
function openDeployScriptLogFd(): 'ignore' | number {
    const logPath = process.env.DEPLOY_LOG_PATH?.trim();
    if (!logPath) {
        return 'ignore';
    }
    try {
        mkdirSync(dirname(logPath), { recursive: true });
        return openSync(logPath, 'w');
    } catch (e) {
        deployLog('failed to open DEPLOY_LOG_PATH', { path: logPath, error: String(e) });
        return 'ignore';
    }
}

/** GitHub push → main only; verify with repo Webhook secret. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEPLOY_REF = 'refs/heads/main';

/**
 * GitHub sends either raw JSON or `application/x-www-form-urlencoded` with `payload=<urlencoded json>`
 * (sometimes prefixed with `utf8=%E2%9C%93&`). Do not use URLSearchParams for `payload`: it mishandles
 * `+` and can break on large bodies; split on `&` and decode the payload segment only.
 */
function parseGitHubFormPayload(rawBody: string): { ref?: string } {
    const segments = rawBody.split('&');
    for (const seg of segments) {
        if (seg.startsWith('payload=')) {
            const encoded = seg.slice('payload='.length);
            const json = decodeURIComponent(encoded.replace(/\+/g, ' '));
            return JSON.parse(json) as { ref?: string };
        }
    }
    throw new SyntaxError('Missing payload in form-encoded webhook body');
}

function parseGitHubPushPayload(rawBody: string, contentType: string | null): { ref?: string } {
    const ct = (contentType ?? '').toLowerCase();
    const trimmed = rawBody.trimStart();
    if (ct.includes('application/x-www-form-urlencoded') || trimmed.startsWith('payload=')) {
        return parseGitHubFormPayload(rawBody);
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

    const delivery = request.headers.get('x-github-delivery') ?? undefined;
    const event = request.headers.get('x-github-event');
    if (event !== 'push') {
        deployLog('ignored non-push event', { delivery, event: event ?? '' });
        return NextResponse.json({ ok: true, ignored: true });
    }

    let payload: { ref?: string };
    try {
        payload = parseGitHubPushPayload(rawBody, request.headers.get('content-type'));
    } catch (e) {
        deployLog('payload parse failed', { delivery, error: String(e) });
        logAppError('deploy-webhook.payload_parse', e, { delivery });
        return NextResponse.json(
            { error: 'Invalid webhook payload (use Content-Type application/json, or form payload= JSON)' },
            { status: 400 },
        );
    }

    if (payload.ref !== DEPLOY_REF) {
        deployLog('ignored ref (not main)', { delivery, ref: payload.ref ?? '' });
        return NextResponse.json({ ok: true, ignored: true });
    }

    resetAppErrorLogFile('github_deploy_webhook');

    const rawScript = process.env.DEPLOY_SCRIPT_PATH?.trim() || '/home/ubuntu/uveraa/deploy.sh';
    const scriptPath = isAbsolute(rawScript) ? resolve(rawScript) : resolve(process.cwd(), rawScript);
    const deployCwd = dirname(scriptPath);
    const logFd = openDeployScriptLogFd();
    const out = logFd === 'ignore' ? 'ignore' : logFd;
    if (typeof logFd === 'number') {
        const banner = `\n--- ${new Date().toISOString()} webhook → ${scriptPath} cwd=${deployCwd} delivery=${delivery ?? '?'}\n`;
        writeSync(logFd, banner);
    }
    // Backgrounded via an intermediate `sh` that exits immediately after launch: this orphans
    // deploy.sh to init(1) right away, so its PPID no longer points into this app's process tree.
    // Without this, `pm2 reload` (run by deploy.sh itself, against this very app) tree-kills by
    // PPID and takes deploy.sh down mid-script — `detached: true` alone only changes the process
    // group, not the PPID chain, so it doesn't protect against that.
    const child = spawn('sh', ['-c', 'bash "$0" &', scriptPath], {
        detached: true,
        stdio: ['ignore', out, out],
        env: process.env,
        cwd: deployCwd,
    });
    if (typeof logFd === 'number') {
        closeSync(logFd);
    }
    child.on('error', (err) => {
        deployLog('spawn failed', { delivery, scriptPath, error: String(err) });
        logAppError('deploy-webhook.spawn', err, { delivery, scriptPath });
    });
    child.on('spawn', () => {
        deployLog('deploy script spawned', { delivery, scriptPath, pid: String(child.pid ?? '') });
    });

    child.unref();

    return NextResponse.json({ ok: true, queued: true, delivery });
}
