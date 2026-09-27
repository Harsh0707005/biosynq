import Image from 'next/image';

/**
 * The mark plus the name, for headers and footers that were showing the word "uveraa" set in
 * whatever font the page happened to use. One component so every surface spells the brand the
 * same way.
 */
export default function UveraaLogo({
    className = '',
    /** Height of the mark in px; the word scales with it. */
    size = 28,
    tone = 'ink',
}: {
    className?: string;
    size?: number;
    tone?: 'ink' | 'cream';
}) {
    return (
        <span className={`inline-flex items-center gap-2 ${className}`}>
            <Image
                src="/uveraa-logo.png"
                alt=""
                width={size}
                height={size}
                className="object-contain"
                style={{ height: size, width: 'auto' }}
                priority
            />
            <span
                className="font-medium lowercase tracking-[-0.03em]"
                style={{
                    fontSize: Math.round(size * 0.72),
                    color: tone === 'cream' ? 'var(--color-cream, #F7F3ED)' : 'var(--color-ink, #191510)',
                }}
            >
                uveraa
            </span>
            <span className="sr-only">Uveraa home</span>
        </span>
    );
}
