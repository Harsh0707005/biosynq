import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { Menu, X } from 'lucide-react';

interface HeaderProps {
    currentPage?: 'home' | 'queries' | 'dashboard';
    showLogin?: boolean;
    onLoginClick?: () => void;
}

export default function Header({ currentPage = 'home', showLogin = true, onLoginClick }: HeaderProps) {
    const { user, logout } = useAuth();
    const isAuthenticated = !!user;
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    const toggleMobileMenu = () => setIsMobileMenuOpen(!isMobileMenuOpen);

    const NavItems = () => {
        if (!isAuthenticated && showLogin) {
            // Home page navigation (not logged in)
            return (
                <>
                    <a href="#hero" className="hover:text-teal-600 transition" onClick={() => setIsMobileMenuOpen(false)}>Home</a>
                    <a href="#features" className="hover:text-teal-600 transition" onClick={() => setIsMobileMenuOpen(false)}>Features</a>
                    <a href="#assistant" className="hover:text-teal-600 transition" onClick={() => setIsMobileMenuOpen(false)}>AI Assistant</a>
                    <a href="#contact" className="hover:text-teal-600 transition" onClick={() => setIsMobileMenuOpen(false)}>Contact</a>
                </>
            );
        } else {
            // Logged-in navigation
            return (
                <>
                    <Link
                        href="/"
                        className={`hover:text-teal-600 transition ${currentPage === 'home' ? 'text-teal-600 font-semibold' : ''}`}
                        onClick={() => setIsMobileMenuOpen(false)}
                    >
                        Home
                    </Link>
                    {/* Queries link removed */}
                    <Link
                        href="/dashboard"
                        className={`hover:text-teal-600 transition ${currentPage === 'dashboard' ? 'text-teal-600 font-semibold' : ''}`}
                        onClick={() => setIsMobileMenuOpen(false)}
                    >
                        Dashboard
                    </Link>
                </>
            );
        }
    };

    return (
        <header className="glass-header fixed top-0 left-0 w-full z-50 bg-white/80 backdrop-blur-md border-b border-white/20">
            <div className="container mx-auto px-4 sm:px-6 h-16 md:h-20 flex justify-between items-center gap-2 md:gap-4">
                {/* Brand */}
                <Link href="/" className="flex items-center space-x-2 md:space-x-3 cursor-pointer z-50 shrink-0">
                    <div className="brand-badge w-8 h-8 md:w-[42px] md:h-[42px]">
                        <span className="brand-dot w-2 h-2 md:w-3 md:h-3"></span>
                    </div>
                    <h1 className="text-xl md:text-2xl font-extrabold tracking-wide text-teal-700">Biosynq</h1>
                </Link>

                {/* Desktop Navigation */}
                <nav className="hidden md:flex space-x-8 text-slate-600 font-medium flex-1 justify-center min-w-0">
                    <NavItems />
                </nav>

                {/* Desktop Login/User Info - Always visible on desktop */}
                <div className="hidden md:flex items-center gap-3 md:gap-4 shrink-0">
                    {!isAuthenticated && showLogin ? (
                        <button
                            onClick={onLoginClick || (() => {})}
                            className="login-btn bg-gradient-to-r from-cyan-500 to-blue-500 text-white px-4 md:px-6 py-2 md:py-2.5 rounded-full font-semibold shadow-lg hover:shadow-cyan-500/30 transition-all whitespace-nowrap text-sm md:text-base"
                        >
                            Login
                        </button>
                    ) : isAuthenticated ? (
                        <div className="flex items-center gap-2 md:gap-4 flex-wrap">
                            <Link 
                                href="/dashboard"
                                className="text-xs md:text-sm text-slate-600 hover:text-teal-600 font-medium transition"
                            >
                                Dashboard
                            </Link>
                            <span className="text-xs md:text-sm text-slate-500 font-medium truncate max-w-[120px]">
                                {user?.name || user?.phoneNumber}
                            </span>
                            <button
                                onClick={logout}
                                className="text-xs md:text-sm text-slate-600 hover:text-red-600 font-medium transition whitespace-nowrap"
                            >
                                Logout
                            </button>
                        </div>
                    ) : null}
                </div>

                {/* Mobile Menu Button */}
                <button
                    className="md:hidden z-50 text-slate-600 hover:text-teal-600 transition"
                    onClick={toggleMobileMenu}
                    aria-label="Toggle menu"
                >
                    {isMobileMenuOpen ? <X size={28} /> : <Menu size={28} />}
                </button>
            </div>

            {/* Mobile Menu Overlay */}
            <div
                className={`fixed inset-0 z-[90] w-full min-h-screen bg-white shadow-2xl border-b border-slate-200 flex flex-col items-center pt-28 space-y-8 text-xl font-medium text-slate-800 transition-all duration-300 md:hidden ${isMobileMenuOpen ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'
                    }`}
            >
                {/* Close Button */}
                <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="absolute top-6 right-6 text-slate-600 hover:text-teal-600 transition p-2"
                    aria-label="Close menu"
                >
                    <X size={28} />
                </button>
                
                <NavItems />
                <div className="pt-8 border-t border-slate-100 w-48 flex flex-col items-center gap-6">
                    {!isAuthenticated && showLogin ? (
                        <button
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                onLoginClick && onLoginClick();
                            }}
                            className="bg-gradient-to-r from-cyan-500 to-blue-500 text-white px-8 py-3 rounded-full font-bold shadow-lg w-full"
                        >
                            Login
                        </button>
                    ) : isAuthenticated ? (
                        <>
                            <span className="text-base text-slate-500">{user?.phoneNumber}</span>
                            <button
                                onClick={() => {
                                    setIsMobileMenuOpen(false);
                                    logout();
                                }}
                                className="text-red-500 font-semibold hover:text-red-600"
                            >
                                Logout
                            </button>
                        </>
                    ) : null}
                </div>
            </div>
        </header>
    );
}
