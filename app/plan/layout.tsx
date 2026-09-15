import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
    title: 'Your supplement package + kit · Uveraa',
    description:
        'Provisional report from your answers. Flat introductory package pricing with optional Thyrocare home collection.',
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
};

export default function PlanLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <link rel="stylesheet" href="/plan-assets/styles.css" />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
            <link
                href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Host+Grotesk:wght@400;500;600;700&family=Inter:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap"
                rel="stylesheet"
            />
            {children}
        </>
    );
}
