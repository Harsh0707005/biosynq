import Link from 'next/link';
import { ArrowRight, LayoutDashboard, MessageCircle } from 'lucide-react';
import UveraaLogo from '@/components/UveraaLogo';

const ORANGE = '#FF4800';
const INK = '#111111';
const INK_2 = '#555555';
const HAIRLINE = '#E7DECF';
const CREAM = '#FAF7F2';

/**
 * Where a mistyped or retired link lands.
 *
 * A dead end is a bad place to leave someone mid-funnel, so this offers the three places they
 * were plausibly heading: the assessment, their dashboard, or a person to ask.
 */
const WAYS_ON = [
    {
        href: '/start',
        title: 'Start your assessment',
        body: 'Three minutes, free, no payment required.',
        Icon: ArrowRight,
    },
    {
        href: '/dashboard',
        title: 'Your dashboard',
        body: 'Your report, blood work and kit, all in one place.',
        Icon: LayoutDashboard,
    },
    {
        href: '/contact',
        title: 'Talk to us',
        body: 'Our care team answers on WhatsApp, 10 AM to 10 PM.',
        Icon: MessageCircle,
    },
] as const;

export default function NotFound() {
    return (
        <main
            className="min-h-screen bg-white"
            style={{ fontFamily: 'DM Sans, sans-serif', color: INK_2 }}
        >
            <header className="border-b" style={{ borderColor: HAIRLINE }}>
                <div className="mx-auto flex max-w-[760px] items-center px-5 py-4 sm:px-6">
                    <Link href="/">
                        <UveraaLogo size={26} />
                    </Link>
                </div>
            </header>

            <div className="mx-auto max-w-[760px] px-5 py-14 sm:px-6 sm:py-20">
                <p
                    className="text-[11.5px] uppercase tracking-[0.14em]"
                    style={{ color: ORANGE, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                >
                    Error 404
                </p>
                <h1
                    className="mt-3 text-[32px] leading-tight sm:text-[44px]"
                    style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: INK }}
                >
                    This page doesn&apos;t exist.
                </h1>
                <p className="mt-4 max-w-xl text-[15px] leading-relaxed sm:text-[16px]">
                    The link may be mistyped, or the page may have moved. Nothing is lost: your
                    answers, report and orders are all still on your account.
                </p>

                <Link
                    href="/"
                    className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3.5 text-[15px] font-semibold text-white transition-transform hover:-translate-y-0.5 sm:w-auto"
                    style={{ background: ORANGE }}
                >
                    Back to home
                    <ArrowRight size={16} />
                </Link>

                <ul className="mt-10 grid gap-3 sm:grid-cols-3">
                    {WAYS_ON.map(({ href, title, body, Icon }) => (
                        <li key={href}>
                            <Link
                                href={href}
                                className="block h-full rounded-2xl border p-4 transition-colors hover:border-[#FF4800]"
                                style={{ borderColor: HAIRLINE, background: CREAM }}
                            >
                                <Icon size={16} style={{ color: ORANGE }} />
                                <p className="mt-2 text-[14.5px] font-semibold" style={{ color: INK }}>
                                    {title}
                                </p>
                                <p className="mt-1 text-[13px] leading-relaxed">{body}</p>
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>
        </main>
    );
}
