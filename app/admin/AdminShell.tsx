'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
    LayoutDashboard,
    Users,
    TestTube,
    FlaskConical,
    ClipboardList,
    Files,
    Stethoscope,
    PhoneCall,
    LogOut,
    Menu,
    X,
    ChevronDown,
    ChevronRight,
    Package,
    TicketPercent,
    MessageCircle,
    HelpCircle,
    Image as ImageIcon,
    Link2,
    Truck,
    Settings as SettingsIcon,
    Mail,
    Terminal,
} from 'lucide-react';

/**
 * The sidebar, in the order the team already knows it. The `group` on an item starts a new labelled
 * section above it; nothing moves, the labels only make a sixteen-item list scannable.
 */
type NavItem = { href: string; label: string; icon: React.ElementType; exact: boolean; group?: string };

const NAV: NavItem[] = [
    { href: '/admin',             label: 'Overview',    icon: LayoutDashboard, exact: true },
    { href: '/admin/agent',       label: 'Agent',       icon: Terminal,        exact: false },
    { href: '/admin/ops',         label: 'Ops',         icon: Package,         exact: false, group: 'Fulfilment' },
    { href: '/admin/shipping-logs', label: 'Shipping Logs', icon: Truck,       exact: false },
    { href: '/admin/email-logs',  label: 'Email Logs',  icon: Mail,            exact: false },
    { href: '/admin/users',       label: 'Users',       icon: Users,           exact: false, group: 'Customers' },
    { href: '/admin/blood-tests', label: 'Blood Tests', icon: TestTube,        exact: false },
    { href: '/admin/redcliffe',   label: 'Lab Booking', icon: FlaskConical,    exact: false },
    { href: '/admin/consultations',label:'Consultations',icon: PhoneCall,      exact: false },
    { href: '/admin/ipds',        label: 'IPDs',        icon: ClipboardList,   exact: false, group: 'Plans' },
    { href: '/admin/questionnaire', label: 'Questionnaire', icon: ClipboardList, exact: false },
    { href: '/admin/openai-files', label: 'Files',      icon: Files,           exact: false },
    { href: '/admin/media',        label: 'Media',      icon: ImageIcon,       exact: false, group: 'Workspace' },
    { href: '/admin/promo-codes', label: 'Promo Codes', icon: TicketPercent,   exact: false },
    { href: '/admin/doctors',     label: 'Doctors',     icon: Stethoscope,     exact: false },
    { href: '/admin/faqs',           label: 'FAQs',          icon: HelpCircle,          exact: false },
    { href: '/admin/links',          label: 'Links',          icon: Link2,                exact: false },
    { href: '/admin/settings',       label: 'Settings',       icon: SettingsIcon,         exact: false },
];

const WHATSAPP_NAV = [
    { href: '/admin/whatsapp/templates', label: 'Templates' },
    { href: '/admin/whatsapp/send', label: 'Send Message' },
    { href: '/admin/whatsapp/chat', label: 'Chat' },
    { href: '/admin/whatsapp/analytics', label: 'Analytics' },
    { href: '/admin/whatsapp/faq-rules', label: 'Keyword Rules' },
    { href: '/admin/whatsapp/inbox', label: 'Inbox' },
    { href: '/admin/whatsapp/logs', label: 'Outbound Logs' },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [whatsAppExpandedByUser, setWhatsAppExpandedByUser] = useState(false);
    const [checking, setChecking] = useState(true);
    const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string | null>(null);
    const [inboxCount, setInboxCount] = useState(0);
    const [badges, setBadges] = useState({ consultations: 0, ipds: 0, bloodTests: 0, users: 0, ops: 0 });

    const isLoginPage = pathname === '/admin/login';
    const isPreviewPage = pathname.startsWith('/admin/ipd-preview/');
    const isWhatsAppRoute =
        pathname.startsWith('/admin/whatsapp/templates') ||
        pathname.startsWith('/admin/whatsapp/send') ||
        pathname.startsWith('/admin/whatsapp/chat') ||
        pathname.startsWith('/admin/whatsapp/analytics') ||
        pathname.startsWith('/admin/whatsapp/faq-rules') ||
        pathname.startsWith('/admin/whatsapp/inbox') ||
        pathname.startsWith('/admin/whatsapp/logs');

    useEffect(() => {
        if (isLoginPage) return;
        fetch('/api/admin/auth')
            .then((res) => { if (!res.ok) router.replace('/admin/login'); else setChecking(false); })
            .catch(() => router.replace('/admin/login'));
    }, [isLoginPage, router]);

    useEffect(() => {
        if (isLoginPage || isPreviewPage) return;
        fetch('/api/admin/meta/last-updated')
            .then((res) => (res.ok ? res.json() : null))
            .then((data: { updatedAt?: string | null } | null) => {
                if (!data?.updatedAt) return;
                const dt = new Date(data.updatedAt);
                if (Number.isNaN(dt.getTime())) return;
                setLastUpdatedLabel(
                    dt.toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                    }),
                );
            })
            .catch(() => {});
    }, [isLoginPage, isPreviewPage]);

    useEffect(() => {
        if (isLoginPage || isPreviewPage) return;
        const poll = () => {
            fetch('/api/admin/whatsapp/inbox/count')
                .then((res) => (res.ok ? res.json() : null))
                .then((data: { count?: number } | null) => {
                    if (typeof data?.count === 'number') setInboxCount(data.count);
                })
                .catch(() => {});
        };
        poll();
        const id = setInterval(poll, 30_000);
        return () => clearInterval(id);
    }, [isLoginPage, isPreviewPage]);

    useEffect(() => {
        if (isLoginPage || isPreviewPage) return;
        const poll = () => {
            fetch('/api/admin/badges/count')
                .then((res) => (res.ok ? res.json() : null))
                .then((data: {
                    consultations?: number;
                    ipds?: number;
                    bloodTests?: number;
                    users?: number;
                    ops?: number;
                } | null) => {
                    if (data) setBadges({
                        consultations: data.consultations ?? 0,
                        ipds: data.ipds ?? 0,
                        bloodTests: data.bloodTests ?? 0,
                        users: data.users ?? 0,
                        ops: data.ops ?? 0,
                    });
                })
                .catch(() => {});
        };
        poll();
        const id = setInterval(poll, 30_000);
        const onRefresh = () => poll();
        window.addEventListener('admin-badges-refresh', onRefresh);
        return () => {
            clearInterval(id);
            window.removeEventListener('admin-badges-refresh', onRefresh);
        };
    }, [isLoginPage, isPreviewPage, pathname]);

    const whatsAppOpen = isWhatsAppRoute || whatsAppExpandedByUser;

    // "Admin › IPDs › Detail" from the nav labels, instead of the raw path ("Ipds / cmv8...").
    const crumbs: string[] = (() => {
        if (pathname === '/admin') return [];
        const wa = WHATSAPP_NAV.find((i) => pathname.startsWith(i.href));
        if (wa) return ['WhatsApp', wa.label];
        if (pathname.startsWith('/admin/whatsapp')) return ['WhatsApp'];
        const item = [...NAV].sort((a, b) => b.href.length - a.href.length).find((i) => !i.exact && pathname.startsWith(i.href));
        if (!item) {
            // Pages that are not in the sidebar (waitlist, pricing-config): the path, in title case.
            return pathname
                .split('/')
                .filter(Boolean)
                .slice(1)
                .map((seg) => seg.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
        }
        const rest = pathname.slice(item.href.length).split('/').filter(Boolean);
        if (rest.length === 0) return [item.label];
        if (rest[0] === 'by-user') return [item.label, 'By user'];
        return [item.label, 'Detail'];
    })();

    if (isLoginPage) return <>{children}</>;

    if (checking) {
        return (
            <div className="min-h-screen bg-white flex items-center justify-center">
                <div className="w-7 h-7 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (isPreviewPage) return <>{children}</>;

    async function handleLogout() {
        await fetch('/api/admin/auth', { method: 'DELETE' });
        router.replace('/admin/login');
    }

    function isActive(item: (typeof NAV)[0]) {
        return item.exact ? pathname === item.href : pathname.startsWith(item.href);
    }

    const navBadges: Record<string, { count: number; color: string }> = {
        '/admin/ops':           { count: badges.ops,           color: 'bg-teal-500'   },
        '/admin/users':         { count: badges.users,         color: 'bg-blue-500'   },
        '/admin/consultations': { count: badges.consultations, color: 'bg-orange-500' },
        '/admin/ipds':          { count: badges.ipds,          color: 'bg-orange-500' },
        '/admin/blood-tests':   { count: badges.bloodTests,    color: 'bg-orange-500' },
    };

    return (
        <div className="flex h-[calc(100vh_-_var(--dev-banner-h))] bg-slate-50 overflow-hidden">
            {sidebarOpen && (
                <div className="fixed inset-0 z-20 bg-black/20 lg:hidden" onClick={() => setSidebarOpen(false)} />
            )}

            {/* Sidebar */}
            <aside className={`fixed top-[var(--dev-banner-h)] bottom-0 lg:top-0 left-0 z-30 w-60 bg-white border-r border-slate-100 flex flex-col transform transition-transform duration-200 lg:relative lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                {/* Brand */}
                <div className="flex items-center gap-2.5 px-5 py-4 border-b border-slate-100">
                    <div className="flex-1 min-w-0">
                        <Image
                            src="/uveraa-logo.png"
                            alt="Uveraa logo"
                            width={144}
                            height={40}
                            className="h-7 w-auto"
                        />
                        <span className="block text-slate-400 text-xs leading-none mt-0.5">Admin</span>
                    </div>
                    <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-slate-600">
                        <X size={16} />
                    </button>
                </div>

                {/* Nav */}
                <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
                    {NAV.map((item) => {
                        const active = isActive(item);
                        const badge = navBadges[item.href];
                        const showBadge = badge && badge.count > 0;
                        return (
                            <div key={item.href}>
                            {item.group && (
                                <p className="px-3 pt-4 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400/90 select-none">
                                    {item.group}
                                </p>
                            )}
                            <Link
                                href={item.href}
                                onClick={() => setSidebarOpen(false)}
                                className={`flex items-center gap-2.5 px-3 py-[7px] rounded-lg text-[13.5px] font-medium transition-all ${
                                    active
                                        ? 'bg-teal-50 text-teal-700'
                                        : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                                }`}
                            >
                                <item.icon size={16} className={active ? 'text-teal-600' : 'text-slate-400'} />
                                <span className="flex-1">{item.label}</span>
                                {showBadge && (
                                    <span className={`min-w-[18px] h-[18px] px-1 rounded-full ${badge.color} text-white text-[10px] font-bold flex items-center justify-center leading-none`}>
                                        {badge.count > 99 ? '99+' : badge.count}
                                    </span>
                                )}
                                {active && !showBadge && <ChevronRight size={13} className="text-teal-400" />}
                            </Link>
                            </div>
                        );
                    })}

                    <div className="pt-3 mt-1 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => setWhatsAppExpandedByUser((prev) => !prev)}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400 hover:bg-slate-50 rounded-lg"
                        >
                            <MessageCircle size={14} />
                            <span className="flex-1 text-left">WhatsApp</span>
                            {!whatsAppOpen && inboxCount > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-white text-[10px] font-bold flex items-center justify-center leading-none">
                                    {inboxCount > 99 ? '99+' : inboxCount}
                                </span>
                            )}
                            <ChevronDown size={14} className={`transition-transform ${whatsAppOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {whatsAppOpen && (
                            <div className="space-y-0.5 pl-2">
                                {WHATSAPP_NAV.map((item) => {
                                    const active = pathname.startsWith(item.href);
                                    const isInbox = item.label === 'Inbox';
                                    return (
                                        <Link
                                            key={item.href}
                                            href={item.href}
                                            onClick={() => setSidebarOpen(false)}
                                            className={`flex items-center gap-2 px-3 py-[7px] rounded-lg text-[13.5px] font-medium transition-all ${
                                                active
                                                    ? 'bg-teal-50 text-teal-700'
                                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                                            }`}
                                        >
                                            <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                                            <span className="flex-1">{item.label}</span>
                                            {isInbox && inboxCount > 0 && (
                                                <span className="ml-1 min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-white text-[10px] font-bold flex items-center justify-center leading-none">
                                                    {inboxCount > 99 ? '99+' : inboxCount}
                                                </span>
                                            )}
                                            {active && !isInbox && <ChevronRight size={13} className="text-teal-400" />}
                                            {active && isInbox && inboxCount === 0 && <ChevronRight size={13} className="text-teal-400" />}
                                        </Link>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </nav>

                {/* Logout */}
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

            {/* Main */}
            <div className="flex-1 flex flex-col overflow-hidden">
                <header className="bg-white border-b border-slate-100 px-4 lg:px-8 py-3.5 flex items-center gap-4 shrink-0">
                    <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-slate-400 hover:text-slate-700">
                        <Menu size={18} />
                    </button>
                    <div className="flex-1">
                        <nav className="flex items-center gap-1.5 text-sm" aria-label="Breadcrumb">
                            <span className={crumbs.length ? 'text-slate-400' : 'font-semibold text-slate-800'}>Admin</span>
                            {crumbs.map((c, i) => (
                                <span key={c} className="flex items-center gap-1.5">
                                    <ChevronRight size={13} className="text-slate-300" />
                                    <span className={i === crumbs.length - 1 ? 'font-semibold text-slate-800' : 'text-slate-400'}>{c}</span>
                                </span>
                            ))}
                        </nav>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                        {lastUpdatedLabel && (
                            <span className="hidden md:inline" title="When the admin data last changed">
                                Updated {lastUpdatedLabel}
                            </span>
                        )}
                        <span className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                            Live
                        </span>
                    </div>
                </header>
                <main className="flex-1 overflow-y-auto p-4 lg:p-8 relative">
                    {children}
                </main>
            </div>
        </div>
    );
}
