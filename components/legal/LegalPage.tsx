import type { ReactNode } from 'react';
import Link from 'next/link';
import UveraaLogo from '@/components/UveraaLogo';
import { MarketingFooter } from '@/components/marketing/SiteChrome';

/**
 * The shell the policy pages share. Deliberately plain: these are read when someone wants an
 * answer about money or their data, so nothing here competes with the text.
 */
export default function LegalPage({
    title,
    updated,
    children,
}: {
    title: string;
    /** When the text last changed, so people can see whether it has moved since they agreed. */
    updated: string;
    children: ReactNode;
}) {
    return (
        <div className="min-h-screen bg-white" style={{ fontFamily: 'DM Sans, sans-serif' }}>
            <header className="border-b" style={{ borderColor: '#E7DECF' }}>
                <div className="mx-auto flex max-w-[780px] items-center justify-between px-5 py-4 sm:px-6">
                    <Link href="/">
                        <UveraaLogo size={26} />
                    </Link>
                    <Link href="/" className="text-[13px]" style={{ color: '#555555' }}>
                        Back to site
                    </Link>
                </div>
            </header>

            <main className="mx-auto max-w-[780px] px-5 py-10 sm:px-6 sm:py-14">
                <h1
                    className="text-[32px] leading-tight sm:text-[40px]"
                    style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: '#111111' }}
                >
                    {title}
                </h1>
                <p className="mt-2 text-[13px]" style={{ color: '#8a8a84' }}>
                    Last updated {updated}
                </p>

                <div
                    className="mt-8 space-y-6 text-[15px] leading-relaxed [&_a]:underline [&_h2]:mt-8 [&_h2]:text-[19px] [&_h2]:font-semibold [&_h2]:text-[#111111] [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5"
                    style={{ color: '#444444' }}
                >
                    {children}
                </div>

                <p className="mt-12 border-t pt-6 text-[13.5px]" style={{ borderColor: '#E7DECF', color: '#555555' }}>
                    Questions about this page? Write to{' '}
                    <a href="mailto:info@uveraa.com" style={{ color: '#FF4800' }}>
                        info@uveraa.com
                    </a>{' '}
                    or message us on{' '}
                    <a href="https://wa.me/919536199000" style={{ color: '#FF4800' }}>
                        WhatsApp
                    </a>
                    .
                </p>
            </main>

            <MarketingFooter />
        </div>
    );
}
