import fs from 'fs';
import path from 'path';

const DEFAULT_RELATIVE_PATH = 'logs/app-errors.log';

function resolveLogPath(): string {
    const fromEnv = process.env.APP_ERROR_LOG_PATH?.trim();
    if (fromEnv && path.isAbsolute(fromEnv)) {
        return fromEnv;
    }
    if (fromEnv) {
        return path.join(process.cwd(), fromEnv);
    }
    return path.join(process.cwd(), DEFAULT_RELATIVE_PATH);
}

function ensureDirForFile(filePath: string) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

/**
 * Truncates the error log and writes a boot banner. Call once per Node process
 * start (Next `instrumentation`) and optionally from a deploy webhook so logs
 * reset after a new deployment.
 */
export function resetAppErrorLogFile(reason: string): void {
    try {
        const logPath = resolveLogPath();
        ensureDirForFile(logPath);
        const deploymentHint =
            process.env.VERCEL_DEPLOYMENT_ID ||
            process.env.RAILWAY_DEPLOYMENT_ID ||
            process.env.FLY_RELEASE_VERSION ||
            process.env.K_REVISION ||
            'local';
        const header = `--- Log reset ${new Date().toISOString()} | reason=${reason} | deployment=${deploymentHint} ---\n`;
        fs.writeFileSync(logPath, header, 'utf8');
    } catch (e) {
        console.error('[appErrorLog] resetAppErrorLogFile failed', e);
    }
}

function formatError(error: unknown): { message: string; stack?: string } {
    if (error instanceof Error) {
        return { message: error.message, stack: error.stack };
    }
    if (typeof error === 'string') {
        return { message: error };
    }
    try {
        return { message: JSON.stringify(error) };
    } catch {
        return { message: String(error) };
    }
}

function serializeExtra(extra?: Record<string, unknown>): string {
    if (!extra || Object.keys(extra).length === 0) {
        return '';
    }
    try {
        return ` | extra=${JSON.stringify(extra)}`;
    } catch {
        return ' | extra=[unserializable]';
    }
}

/**
 * Append one error line to the log file and mirror to stderr.
 */
export function logAppError(scope: string, error: unknown, extra?: Record<string, unknown>): void {
    const { message, stack } = formatError(error);
    const ts = new Date().toISOString();
    const line = `[${ts}] [${scope}] ${message}${serializeExtra(extra)}${stack ? `\n${stack}` : ''}\n`;

    try {
        const logPath = resolveLogPath();
        ensureDirForFile(logPath);
        fs.appendFileSync(logPath, line, 'utf8');
    } catch (appendErr) {
        console.error('[appErrorLog] append failed', appendErr);
    }

    console.error(`[${scope}]`, message, extra ?? '', error);
}

const globalHandlers = globalThis as typeof globalThis & { __appErrorLogHandlers?: boolean };

/**
 * Log unhandled rejections and uncaught exceptions once per process.
 */
export function registerProcessErrorHandlers(): void {
    if (globalHandlers.__appErrorLogHandlers) {
        return;
    }
    globalHandlers.__appErrorLogHandlers = true;

    process.on('unhandledRejection', (reason) => {
        logAppError('process.unhandledRejection', reason);
    });

    process.on('uncaughtException', (err) => {
        logAppError('process.uncaughtException', err);
    });
}
