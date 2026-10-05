'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import UveraaLogo from '@/components/UveraaLogo';

const RELOAD_FLAG = 'uveraa_error_reload_at';

/**
 * Errors that mean "this tab is running an older build than the server", not "something is
 * broken". Every deploy briefly produces them for anyone with a page already open: the chunk or
 * server action the old page asks for is gone. A reload fetches the current build and fixes it.
 */
function isStaleDeployError(error: Error): boolean {
    return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Failed to find Server Action|Importing a module script failed/i.test(
        `${error.name} ${error.message}`,
    );
}

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error('[app error]', error);

        if (!isStaleDeployError(error)) return;
        try {
            // Once per minute at most, so a genuinely missing file cannot become a reload loop.
            const last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? 0);
            if (Date.now() - last < 60_000) return;
            sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
        } catch {
            // Storage blocked: fall through to the manual buttons below.
            return;
        }
        window.location.reload();
    }, [error]);

    return (
        <main className="min-h-screen bg-white" style={{ fontFamily: 'DM Sans, sans-serif', color: '#555555' }}>
            <header className="border-b" style={{ borderColor: '#E7DECF' }}>
                <div className="mx-auto flex max-w-[760px] items-center px-5 py-4 sm:px-6">
                    <Link href="/">
                        <UveraaLogo size={26} />
                    </Link>
                </div>
            </header>
            <div className="mx-auto max-w-[760px] px-5 py-14 sm:px-6 sm:py-20">
                <h1 className="text-[28px] leading-tight sm:text-[38px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: '#111111' }}>
                    Something went wrong on our side.
                </h1>
                <p className="mt-4 max-w-xl text-[15px] leading-relaxed">
                    Your answers, booking and payment are safe. Reloading usually fixes it, especially if we have just updated the site.
                </p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="inline-flex items-center justify-center rounded-full px-6 py-3.5 text-[15px] font-semibold text-white"
                        style={{ background: '#FF4800' }}
                    >
                        Reload this page
                    </button>
                    <button
                        type="button"
                        onClick={reset}
                        className="inline-flex items-center justify-center rounded-full border px-6 py-3.5 text-[15px] font-semibold"
                        style={{ borderColor: '#E7DECF', color: '#111111' }}
                    >
                        Try again
                    </button>
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center justify-center rounded-full border px-6 py-3.5 text-[15px] font-semibold"
                        style={{ borderColor: '#E7DECF', color: '#111111' }}
                    >
                        Go to my dashboard
                    </Link>
                </div>
            </div>
        </main>
    );
}
