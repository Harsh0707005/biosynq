/**
 * Always-visible strip marking the dev environment (DEV_SAFE_MODE). dev.uveraa.com runs a copy
 * of production data, so it has to be impossible to mistake for the live site.
 *
 * It sits in the top `--dev-banner-h` of the viewport. Page-level fixed and sticky bars offset
 * themselves by that variable, which is 0 everywhere else, so nothing moves on production.
 * Clicks pass straight through it.
 */
export default function DevBanner() {
    return (
        <div
            role="status"
            aria-label="Dev environment"
            className="pointer-events-none fixed inset-x-0 top-0 flex items-center justify-center gap-2 overflow-hidden px-3 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#1a1300]"
            style={{
                zIndex: 2147483647,
                height: 'var(--dev-banner-h)',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                backgroundColor: '#fbbf24',
                backgroundImage:
                    'repeating-linear-gradient(135deg, rgba(0,0,0,0.09) 0 10px, transparent 10px 20px)',
                boxShadow: '0 1px 0 rgba(0,0,0,0.18)',
            }}
        >
            <span className="rounded-sm bg-[#1a1300] px-1.5 py-px text-[#fbbf24]">Dev</span>
            <span className="truncate">
                <span className="sm:hidden">Test copy · messages &amp; payments sandboxed</span>
                <span className="hidden sm:inline">
                    Dev environment · copy of production data · WhatsApp, email &amp; payments are sandboxed
                </span>
            </span>
        </div>
    );
}
