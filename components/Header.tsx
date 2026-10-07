'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { Menu, X } from 'lucide-react';
import { useDashboardAccess } from '@/lib/hooks/useDashboardAccess';

interface HeaderProps {
    currentPage?: 'home' | 'queries' | 'dashboard';
    showLogin?: boolean;
    onLoginClick?: () => void;
}

export default function Header({ currentPage = 'home', showLogin = true, onLoginClick }: HeaderProps) {
    const { user, logout } = useAuth();
    const isAuthenticated = !!user;
    const canOpenDashboard = useDashboardAccess();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    const toggleMobileMenu = () => setIsMobileMenuOpen(!isMobileMenuOpen);

    const navLinkClass = (page?: string) =>
        `transition-colors duration-150 ${currentPage === page ? 'font-semibold' : ''}`;

    const NavItems = () => {
        if (!isAuthenticated && showLogin) {
            return (
                <>
                    <a href="#hero"      className={navLinkClass()} style={{ color: currentPage === 'home' ? '#1e4a30' : undefined }} onClick={() => setIsMobileMenuOpen(false)}>Home</a>
                    <a href="#how-it-works" className={navLinkClass()} onClick={() => setIsMobileMenuOpen(false)}>How it works</a>
                    <a href="#assistant" className={navLinkClass()} onClick={() => setIsMobileMenuOpen(false)}>AI Assistant</a>
                    <a href="#contact"   className={navLinkClass()} onClick={() => setIsMobileMenuOpen(false)}>Contact</a>
                </>
            );
        } else {
            return (
                <>
                    <Link href="/" className={navLinkClass('home')} style={currentPage === 'home' ? { color: '#1e4a30' } : undefined} onClick={() => setIsMobileMenuOpen(false)}>
                        Home
                    </Link>
                    <Link href="/#how-it-works" className={navLinkClass()} onClick={() => setIsMobileMenuOpen(false)}>
                        How it works
                    </Link>
                    {canOpenDashboard && (
                        <Link href="/dashboard" className={navLinkClass('dashboard')} style={currentPage === 'dashboard' ? { color: '#1e4a30' } : undefined} onClick={() => setIsMobileMenuOpen(false)}>
                            Dashboard
                        </Link>
                    )}
                </>
            );
        }
    };

    return (
        <header className="glass-header fixed top-[var(--chrome-top-h)] left-0 w-full z-50">
            <div className="container mx-auto px-4 sm:px-6 h-16 md:h-20 flex justify-between items-center gap-2 md:gap-4 relative">
                {/* Brand */}
                <Link href="/" className="flex items-center space-x-2 md:space-x-3 cursor-pointer z-50 shrink-0">
                    <Image
                        src="/uveraa-logo.png"
                        alt="Uveraa logo"
                        width={168}
                        height={48}
                        className="h-8 md:h-10 w-auto"
                        priority
                    />
                </Link>

                {/* Desktop Navigation */}
                <nav
                    className="hidden md:flex items-center space-x-8 font-medium absolute left-1/2 -translate-x-1/2"
                    style={{ color: '#3d5244' }}
                >
                    <NavItems />
                </nav>

                {/* Desktop Login/User Info */}
                <div className="hidden md:flex items-center gap-3 md:gap-4 shrink-0">
                    {!isAuthenticated && showLogin ? (
                        <button
                            onClick={onLoginClick || (() => {})}
                            className="login-btn text-white px-4 md:px-6 py-2 md:py-2.5 rounded-full font-semibold shadow-md transition-all whitespace-nowrap text-sm md:text-base"
                            style={{ background: '#1e4a30' }}
                        >
                            Login
                        </button>
                    ) : isAuthenticated ? (
                        <div className="flex items-center gap-2 md:gap-4 flex-wrap">
                            {canOpenDashboard && (
                                <Link href="/dashboard" className="text-xs md:text-sm font-medium transition" style={{ color: '#3d5244' }}>
                                    Dashboard
                                </Link>
                            )}
                            <span className="text-xs md:text-sm font-medium truncate max-w-[120px]" style={{ color: '#6b7f71' }}>
                                {user?.name || user?.phoneNumber}
                            </span>
                            <button onClick={logout} className="text-xs md:text-sm font-medium transition hover:text-red-600" style={{ color: '#3d5244' }}>
                                Logout
                            </button>
                        </div>
                    ) : null}
                </div>

                {/* Mobile Menu Button */}
                <button className="md:hidden z-50 transition" style={{ color: '#3d5244' }} onClick={toggleMobileMenu} aria-label="Toggle menu">
                    {isMobileMenuOpen ? <X size={28} /> : <Menu size={28} />}
                </button>
            </div>

            {/* Mobile Menu Overlay */}
            <div
                className={`fixed inset-0 z-[90] w-full min-h-screen flex flex-col items-center pt-28 space-y-8 text-xl font-medium transition-all duration-300 md:hidden ${isMobileMenuOpen ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'}`}
                style={{ background: '#f7f4ee', color: '#1c2b1f' }}
            >
                <button onClick={() => setIsMobileMenuOpen(false)} className="absolute top-6 right-6 transition p-2" style={{ color: '#3d5244' }} aria-label="Close menu">
                    <X size={28} />
                </button>

                <NavItems />

                <div className="pt-8 w-48 flex flex-col items-center gap-6" style={{ borderTop: '1px solid #d8d1c2' }}>
                    {!isAuthenticated && showLogin ? (
                        <button
                            onClick={() => { setIsMobileMenuOpen(false); onLoginClick && onLoginClick(); }}
                            className="text-white px-8 py-3 rounded-full font-bold shadow-lg w-full"
                            style={{ background: '#1e4a30' }}
                        >
                            Login
                        </button>
                    ) : isAuthenticated ? (
                        <>
                            <span className="text-base" style={{ color: '#6b7f71' }}>{user?.phoneNumber}</span>
                            <button onClick={() => { setIsMobileMenuOpen(false); logout(); }} className="font-semibold text-red-500 hover:text-red-600">
                                Logout
                            </button>
                        </>
                    ) : null}
                </div>
            </div>
        </header>
    );
}
