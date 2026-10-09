import Link from 'next/link';
import { ArrowRight, Facebook, Instagram, Menu } from 'lucide-react';
import UveraaLogo from '@/components/UveraaLogo';
import { SOCIAL_LINKS } from '@/lib/social';

export const BRAND = {
    orange: '#FF4800',
    ink: '#111111',
    ink2: '#555555',
    muted: '#8a8a84',
    hairline: '#E7DECF',
    cream: '#FAF7F2',
    cream2: '#FBF1E2',
} as const;

const NAV = [
    { href: '/about', label: 'About' },
    { href: '/pricing', label: 'Pricing' },
    { href: '/testimonials', label: 'Testimonials' },
    { href: '/contact', label: 'Contact' },
] as const;

/** Shared top bar for the About, Pricing and Contact pages. */
export function MarketingHeader({ current }: { current?: 'about' | 'pricing' | 'testimonials' | 'contact' }) {
    return (
        <header className="sticky top-[var(--chrome-top-h)] z-40 border-b bg-white/90 backdrop-blur" style={{ borderColor: BRAND.hairline }}>
            <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
                <Link href="/" aria-label="Uveraa home">
                    <UveraaLogo size={26} />
                </Link>

                <nav className="hidden items-center gap-7 sm:flex" aria-label="Main">
                    {NAV.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="text-[14px] transition-colors hover:text-[#111]"
                            style={{
                                color: current === item.label.toLowerCase() ? BRAND.ink : BRAND.ink2,
                                fontWeight: current === item.label.toLowerCase() ? 600 : 400,
                            }}
                            aria-current={current === item.label.toLowerCase() ? 'page' : undefined}
                        >
                            {item.label}
                        </Link>
                    ))}
                </nav>

                <div className="flex items-center gap-2">
                    <Link
                        href="/start"
                        className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] font-semibold text-white"
                        style={{ background: BRAND.orange }}
                    >
                        Get started
                        <ArrowRight size={14} />
                    </Link>

                    {/* No-JS mobile menu */}
                    <details className="relative sm:hidden">
                        <summary
                            className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full border [&::-webkit-details-marker]:hidden"
                            style={{ borderColor: BRAND.hairline }}
                            aria-label="Menu"
                        >
                            <Menu size={16} />
                        </summary>
                        <div
                            className="absolute right-0 mt-2 w-44 rounded-2xl border bg-white p-2 shadow-lg"
                            style={{ borderColor: BRAND.hairline }}
                        >
                            {NAV.map((item) => (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className="block rounded-xl px-3 py-2.5 text-[14px]"
                                    style={{ color: BRAND.ink }}
                                >
                                    {item.label}
                                </Link>
                            ))}
                        </div>
                    </details>
                </div>
            </div>
        </header>
    );
}

function FooterColumn({ title, links }: { title: string; links: Array<{ href: string; label: string }> }) {
    return (
        <div>
            <p className="text-[13px] font-semibold" style={{ color: BRAND.ink }}>
                {title}
            </p>
            <ul className="mt-3 space-y-2 text-[13.5px]" style={{ color: BRAND.ink2 }}>
                {links.map((l) => (
                    <li key={l.label}>
                        <Link href={l.href} className="hover:text-[#111]">
                            {l.label}
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** The site footer for the marketing pages: company, package, legal, and the social profiles. */
export function MarketingFooter({ flush = false }: { flush?: boolean } = {}) {
    return (
        <footer className={`${flush ? '' : 'mt-20'} border-t`} style={{ borderColor: BRAND.hairline, background: BRAND.cream }}>
            <div className="site-footer-grid mx-auto max-w-[1120px] px-5 py-12 sm:px-6">
                <div>
                    <UveraaLogo size={28} />
                    <p className="mt-3 max-w-xs text-[13.5px] leading-relaxed" style={{ color: BRAND.ink2 }}>
                        Supplements set by your blood, signed off by a doctor. Your body, your truth.
                    </p>
                    <div className="mt-5 flex gap-3">
                        <a
                            href={SOCIAL_LINKS.instagram}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Uveraa on Instagram"
                            className="flex size-9 items-center justify-center rounded-full border bg-white transition-colors hover:border-[#FF4800] hover:text-[#FF4800]"
                            style={{ borderColor: BRAND.hairline }}
                        >
                            <Instagram size={16} />
                        </a>
                        <a
                            href={SOCIAL_LINKS.facebook}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Uveraa on Facebook"
                            className="flex size-9 items-center justify-center rounded-full border bg-white transition-colors hover:border-[#FF4800] hover:text-[#FF4800]"
                            style={{ borderColor: BRAND.hairline }}
                        >
                            <Facebook size={16} />
                        </a>
                    </div>
                </div>

                <FooterColumn
                    title="Company"
                    links={[
                        { href: '/about', label: 'About us' },
                        { href: '/pricing', label: 'Pricing' },
                        { href: '/testimonials', label: 'Testimonials' },
                        { href: '/contact', label: 'Contact us' },
                    ]}
                />
                <FooterColumn
                    title="Your package"
                    links={[
                        { href: '/plan', label: 'Get your package' },
                        { href: '/#how-it-works', label: 'How it works' },
                        { href: '/pricing#faq', label: 'Pricing FAQs' },
                    ]}
                />
                <FooterColumn
                    title="Legal"
                    links={[
                        { href: '/privacy', label: 'Privacy' },
                        { href: '/disclaimer', label: 'Medical disclaimer' },
                        { href: '/terms', label: 'Terms' },
                        { href: '/refund', label: 'Refund policy' },
                    ]}
                />
            </div>
            <p className="mx-auto max-w-[1120px] px-5 pb-8 text-[12px] sm:px-6" style={{ color: BRAND.muted }}>
                Not intended to diagnose, treat, cure or prevent any disease. Blood work fulfilled via Thyrocare. ©{' '}
                {new Date().getFullYear()} Uveraa.
            </p>
        </footer>
    );
}

/** Eyebrow + serif heading used at the top of every section. */
export function SectionHeading({
    eyebrow,
    title,
    lead,
    align = 'left',
}: {
    eyebrow?: string;
    title: React.ReactNode;
    lead?: string;
    align?: 'left' | 'center';
}) {
    return (
        <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
            {eyebrow && (
                <p
                    className="text-[11.5px] uppercase tracking-[0.14em]"
                    style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                >
                    {eyebrow}
                </p>
            )}
            <h2
                className="mt-2 text-[28px] leading-tight sm:text-[38px]"
                style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}
            >
                {title}
            </h2>
            {lead && (
                <p className="mt-3 text-[15.5px] leading-relaxed" style={{ color: BRAND.ink2 }}>
                    {lead}
                </p>
            )}
        </div>
    );
}
