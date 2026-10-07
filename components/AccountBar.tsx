'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

/** Admin and doctor consoles have their own sign-out and their own session. */
const HIDDEN_PREFIXES = ['/admin', '/doctor'];

/**
 * A slim strip across the top of every customer screen while someone is signed in, with Log out at
 * the right. Pages keep their own headers: this reserves its own height through --account-bar-h,
 * the same way the dev banner does, and every fixed or sticky bar already offsets itself by the
 * combined --chrome-top-h.
 */
export default function AccountBar() {
    const { user, loading, logout } = useAuth();
    const pathname = usePathname() ?? '';
    const visible = !loading && !!user && !HIDDEN_PREFIXES.some((p) => pathname.startsWith(p));

    useEffect(() => {
        const root = document.documentElement;
        if (visible) root.setAttribute('data-account-bar', 'on');
        else root.removeAttribute('data-account-bar');
        return () => root.removeAttribute('data-account-bar');
    }, [visible]);

    if (!visible || !user) return null;

    const label = user.name?.trim().split(/\s+/)[0] || user.phoneNumber;

    return (
        <div
            className="fixed inset-x-0 z-[55] flex items-center justify-between gap-3 border-b px-4 sm:px-6"
            style={{
                top: 'var(--dev-banner-h)',
                height: 'var(--account-bar-h)',
                background: '#FAF7F2',
                borderColor: '#E7DECF',
                fontFamily: 'DM Sans, sans-serif',
            }}
        >
            <span className="truncate text-[12px]" style={{ color: '#8a8a84' }}>
                Signed in as <span style={{ color: '#555555', fontWeight: 600 }}>{label}</span>
            </span>
            <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-black/5"
                style={{ color: '#111111' }}
            >
                <LogOut size={13} />
                Log out
            </button>
        </div>
    );
}
