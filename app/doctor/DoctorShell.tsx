'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
    ClipboardList,
    CheckCircle,
    LogOut,
    Menu,
    X,
    ChevronRight,
} from 'lucide-react';

const NAV = [
    { href: '/doctor', label: 'Case Queue', icon: ClipboardList, exact: true },
    { href: '/doctor/completed', label: 'Completed', icon: CheckCircle, exact: false },
];

export default function DoctorShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [checking, setChecking] = useState(true);

    const isLoginPage = pathname === '/doctor/login';

    useEffect(() => {
        if (isLoginPage) { setChecking(false); return; }
        fetch('/api/doctor/auth')
            .then((res) => { if (!res.ok) router.replace('/doctor/login'); else setChecking(false); })
            .catch(() => router.replace('/doctor/login'));
    }, [isLoginPage, router]);

    if (isLoginPage) return <>{children}</>;

    if (checking) {
        return (
            <div className="min-h-screen bg-white flex items-center justify-center">
                <div className="w-7 h-7 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    async function handleLogout() {
        await fetch('/api/doctor/auth', { method: 'DELETE' });
        router.replace('/doctor/login');
    }

    function isActive(item: (typeof NAV)[0]) {
        return item.exact ? pathname === item.href : pathname.startsWith(item.href);
    }

    return (
        <div className="flex h-[calc(100vh_-_var(--dev-banner-h))] bg-slate-50 overflow-hidden">
            {sidebarOpen && (
                <div className="fixed inset-0 z-20 bg-black/20 lg:hidden" onClick={() => setSidebarOpen(false)} />
            )}

            {/* Sidebar */}
            <aside className={`fixed top-[var(--dev-banner-h)] bottom-0 lg:top-0 left-0 z-30 w-60 bg-white border-r border-slate-100 flex flex-col transform transition-transform duration-200 lg:relative lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                <div className="flex items-center gap-2.5 px-5 py-4 border-b border-slate-100">
                    <div className="flex-1 min-w-0">
                        <Image
                            src="/uveraa-logo.png"
                            alt="Uveraa logo"
                            width={144}
                            height={40}
                            className="h-7 w-auto"
                        />
                        <span className="block text-slate-400 text-xs leading-none mt-0.5">Doctor</span>
                    </div>
                    <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-slate-600">
                        <X size={16} />
                    </button>
                </div>

                <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
                    {NAV.map((item) => {
                        const active = isActive(item);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setSidebarOpen(false)}
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                                    active
                                        ? 'bg-teal-50 text-teal-700'
                                        : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                                }`}
                            >
                                <item.icon size={16} className={active ? 'text-teal-600' : 'text-slate-400'} />
                                <span className="flex-1">{item.label}</span>
                                {active && <ChevronRight size={13} className="text-teal-400" />}
                            </Link>
                        );
                    })}
                </nav>

                <div className="px-3 py-3 border-t border-slate-100">
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-400 hover:bg-red-50 hover:text-red-500 transition-all"
                    >
                        <LogOut size={16} />
                        Sign Out
                    </button>
                </div>
            </aside>

            <div className="flex-1 flex flex-col overflow-hidden">
                <header className="bg-white border-b border-slate-100 px-4 lg:px-8 py-3.5 flex items-center gap-4 shrink-0">
                    <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-slate-400 hover:text-slate-700">
                        <Menu size={18} />
                    </button>
                    <div className="flex-1">
                        <nav className="flex items-center gap-1.5 text-sm">
                            <span className="font-semibold text-slate-800">Doctor</span>
                            {pathname !== '/doctor' && (
                                <>
                                    <ChevronRight size={13} className="text-slate-300" />
                                    <span className="text-slate-500 capitalize">
                                        {pathname.split('/').filter(Boolean).slice(1).join(' / ').replace(/-/g, ' ')}
                                    </span>
                                </>
                            )}
                        </nav>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                        <span className="text-xs text-slate-400">Live</span>
                    </div>
                </header>
                <main className="flex-1 overflow-y-auto p-4 lg:p-8">{children}</main>
            </div>
        </div>
    );
}
