import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, Facebook, Instagram, Mail, MapPin, MessageCircle } from 'lucide-react';
import { BRAND, MarketingFooter, MarketingHeader, SectionHeading } from '@/components/marketing/SiteChrome';
import ContactForm from '@/components/marketing/ContactForm';
import { SOCIAL_LINKS } from '@/lib/social';
import { prisma } from '@/lib/prisma/db';

// Built ahead of time and refreshed every few minutes; an edit in the admin panel refreshes it at once.
export const revalidate = 300;

export const metadata: Metadata = {
    title: 'Contact us | Uveraa',
    description:
        'Message the Uveraa team on WhatsApp or email, or send us a note. Questions about your plan, blood work, an order or a partnership all reach the right person.',
};

const WHATSAPP = 'https://wa.me/919536199000';

const QUICK = [
    {
        icon: MessageCircle,
        title: 'WhatsApp',
        body: 'The quickest way to reach us.',
        action: { href: WHATSAPP, label: '+91 95361 99000' },
    },
    {
        icon: Mail,
        title: 'Email',
        body: 'We reply within 24 hours.',
        action: { href: 'mailto:info@uveraa.com', label: 'info@uveraa.com' },
    },
    {
        icon: Clock,
        title: 'Hours',
        body: 'Our care team answers on WhatsApp, 10 AM to 10 PM.',
    },
] as const;

/**
 * Shown only if the database cannot be read. The live list is edited in Admin → FAQs under
 * "Contact page quick answers"; these are the answers it was seeded with.
 */
const FALLBACK_FAQS: Array<{ id: string; question: string; answer: string }> = [
    { id: 'f1', question: 'How long does the assessment take?', answer: 'It comes in two short parts. The first, before you pay, takes a few minutes; the rest follows once your blood work is arranged. Your answers are saved as you go, so you can stop and carry on later.' },
    { id: 'f2', question: 'How do I get my personalised plan?', answer: 'Once your blood work and answers are in, a doctor and a nutritionist review them together and release your plan. We tell you on WhatsApp and by email when it is ready to review.' },
    { id: 'f3', question: 'Can I talk to the clinical team?', answer: 'Yes. Message us on WhatsApp or write to us and say it is a clinical question. A doctor or nutritionist will answer.' },
    { id: 'f4', question: 'What if I have dietary restrictions or allergies?', answer: 'The questionnaire asks about your diet, medicines and allergies, and your plan is built around them. Tell the team if anything changes.' },
    { id: 'f5', question: 'How do I follow my progress?', answer: 'Your dashboard opens once your plan is released. It tracks your kit, your daily sachets and your results, and your clinical team checks in each month.' },
    { id: 'f6', question: 'Is my health data safe?', answer: 'Your reports and markers are visible only to you and your clinical team, and are never shared without your consent. Our privacy policy has the detail.' },
];

async function loadQuickAnswers(): Promise<Array<{ id: string; question: string; answer: string }>> {
    try {
        return await prisma.faq.findMany({
            where: { placement: 'contact', isActive: true },
            orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
            select: { id: true, question: true, answer: true },
        });
    } catch (error) {
        console.error('[contact] could not read quick answers:', error);
        return FALLBACK_FAQS;
    }
}

export default async function ContactPage() {
    const faqs = await loadQuickAnswers();
    return (
        <div className="min-h-screen bg-white" style={{ fontFamily: 'DM Sans, sans-serif', color: BRAND.ink2 }}>
            <MarketingHeader current="contact" />

            <main>
                <section style={{ background: BRAND.cream }}>
                    <div className="mx-auto max-w-[1120px] px-5 py-14 text-center sm:px-6 md:py-20">
                        <p
                            className="text-[11.5px] uppercase tracking-[0.14em]"
                            style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                        >
                            Contact us
                        </p>
                        <h1
                            className="mx-auto mt-3 max-w-3xl text-[36px] leading-[1.08] sm:text-[52px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}
                        >
                            Get in touch
                        </h1>
                        <p className="mx-auto mt-5 max-w-2xl text-[16.5px] leading-relaxed">
                            Questions about the assessment, your blood work, an order, or working with us? Questions about
                            your plan or an order all reach the same team.
                        </p>
                    </div>
                </section>

                {/* Quick contact */}
                <section className="mx-auto max-w-[1120px] px-5 sm:px-6">
                    <div className="-mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {QUICK.map(({ icon: Icon, title, body, ...rest }) => {
                            const action = 'action' in rest ? rest.action : undefined;
                            return (
                                <article key={title} className="rounded-3xl border bg-white p-6 shadow-sm" style={{ borderColor: BRAND.hairline }}>
                                    <span className="flex size-10 items-center justify-center rounded-full" style={{ background: '#FFEDE5', color: BRAND.orange }}>
                                        <Icon size={18} />
                                    </span>
                                    <h2 className="mt-3 text-[16.5px] font-semibold" style={{ color: BRAND.ink }}>
                                        {title}
                                    </h2>
                                    <p className="mt-1 text-[14px] leading-relaxed">{body}</p>
                                    {action && (
                                        <a href={action.href} className="mt-2 inline-block break-all text-[14px] font-semibold underline underline-offset-4" style={{ color: BRAND.orange }}>
                                            {action.label}
                                        </a>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                </section>

                {/* Form + other ways */}
                <section className="mx-auto grid max-w-[1120px] gap-10 px-5 py-16 sm:px-6 md:grid-cols-[1.15fr_0.85fr] md:py-24">
                    <div>
                        <SectionHeading
                            eyebrow="Write to us"
                            title="Send us a message"
                            lead="Tell us a little about what you need and we will get back to you within 24 hours. For anything urgent, use WhatsApp."
                        />
                        <div className="mt-7">
                            <ContactForm />
                        </div>
                    </div>

                    <aside className="space-y-4">
                        <div className="rounded-3xl border p-6" style={{ borderColor: BRAND.hairline, background: BRAND.cream }}>
                            <h3 className="text-[20px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                Other ways to reach us
                            </h3>
                            <ul className="mt-4 space-y-4 text-[14.5px]">
                                <li className="flex gap-3">
                                    <MessageCircle size={18} className="mt-0.5 shrink-0" style={{ color: BRAND.orange }} />
                                    <span>
                                        <a href={WHATSAPP} className="font-semibold underline underline-offset-4" style={{ color: BRAND.ink }}>
                                            WhatsApp +91 95361 99000
                                        </a>
                                        <br />
                                        Order updates, blood work, anything about your kit.
                                    </span>
                                </li>
                                <li className="flex gap-3">
                                    <Mail size={18} className="mt-0.5 shrink-0" style={{ color: BRAND.orange }} />
                                    <span>
                                        <a href="mailto:info@uveraa.com" className="font-semibold underline underline-offset-4" style={{ color: BRAND.ink }}>
                                            info@uveraa.com
                                        </a>
                                        <br />
                                        General, support, clinical and partnership enquiries.
                                    </span>
                                </li>
                                <li className="flex gap-3">
                                    <MapPin size={18} className="mt-0.5 shrink-0" style={{ color: BRAND.orange }} />
                                    <span>
                                        <strong style={{ color: BRAND.ink }}>Corporate office</strong>
                                        <br />
                                        Opera House, Mumbai
                                        <br />
                                        <strong className="mt-2 inline-block" style={{ color: BRAND.ink }}>Operations office</strong>
                                        <br />
                                        Readymade Complex, Indore
                                    </span>
                                </li>
                            </ul>
                        </div>

                        <div className="rounded-3xl border p-6" style={{ borderColor: BRAND.hairline }}>
                            <h3 className="text-[16.5px] font-semibold" style={{ color: BRAND.ink }}>
                                Follow us
                            </h3>
                            <div className="mt-3 flex gap-3">
                                <a
                                    href={SOCIAL_LINKS.instagram}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[14px] font-medium transition-colors hover:border-[#FF4800] hover:text-[#FF4800]"
                                    style={{ borderColor: BRAND.hairline, color: BRAND.ink }}
                                >
                                    <Instagram size={16} />
                                    Instagram
                                </a>
                                <a
                                    href={SOCIAL_LINKS.facebook}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[14px] font-medium transition-colors hover:border-[#FF4800] hover:text-[#FF4800]"
                                    style={{ borderColor: BRAND.hairline, color: BRAND.ink }}
                                >
                                    <Facebook size={16} />
                                    Facebook
                                </a>
                            </div>
                        </div>

                        <p className="px-1 text-[13px] leading-relaxed" style={{ color: BRAND.muted }}>
                            Your report, orders and kit details live on your dashboard once your plan is released. To get a
                            copy of your data or delete your account, write to info@uveraa.com.
                        </p>
                    </aside>
                </section>

                {faqs.length > 0 && (
                    <section className="mx-auto max-w-[1120px] px-5 sm:px-6">
                        <SectionHeading eyebrow="FAQ" title="Quick answers" align="center" />
                        <div className="mt-10 grid gap-4 md:grid-cols-2">
                            {faqs.map((f) => (
                                <article key={f.id} className="rounded-3xl border p-6" style={{ borderColor: BRAND.hairline, background: BRAND.cream }}>
                                    <h3 className="text-[16.5px] font-semibold" style={{ color: BRAND.ink }}>
                                        {f.question}
                                    </h3>
                                    <p className="mt-2 whitespace-pre-line text-[14.5px] leading-relaxed">{f.answer}</p>
                                </article>
                            ))}
                        </div>
                        <p className="mt-8 text-center text-[14px]">
                            More on pricing?{' '}
                            <Link href="/pricing#faq" className="font-semibold underline underline-offset-4" style={{ color: BRAND.orange }}>
                                Pricing FAQs
                            </Link>
                        </p>
                    </section>
                )}
            </main>

            <MarketingFooter />
        </div>
    );
}
