'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

interface HeaderProps {
    currentPage?: 'home' | 'queries' | 'dashboard';
    showLogin?: boolean;
    onLoginClick?: () => void;
}


export default function Header({ currentPage = 'home', showLogin = true, onLoginClick }: HeaderProps) {
    const { user, logout } = useAuth();
    const isAuthenticated = !!user;

    return (
        <header className="glass-header fixed top-0 left-0 w-full z-40">
            <div className="container mx-auto px-6 h-20 flex justify-between items-center">
                {/* Brand */}
                <Link href="/" className="flex items-center space-x-3 cursor-pointer">
                    <div className="brand-badge">
                        <span className="brand-dot"></span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-wide text-teal-700">MediPortal</h1>
                </Link>

                {/* Navigation */}
                <nav className="hidden md:flex space-x-8 text-slate-600 font-medium">
                    {!isAuthenticated && showLogin ? (
                        // Home page navigation (not logged in)
                        <>
                            <a
                                href="#hero"
                                className="hover:text-teal-600 transition"
                            >
                                Home
                            </a>
                            <a
                                href="#features"
                                className="hover:text-teal-600 transition"
                            >
                                Features
                            </a>
                            <a
                                href="#assistant"
                                className="hover:text-teal-600 transition"
                            >
                                AI Assistant
                            </a>
                            <a
                                href="#contact"
                                className="hover:text-teal-600 transition"
                            >
                                Contact
                            </a>
                        </>
                    ) : (
                        // Logged-in navigation
                        <>
                            <Link
                                href="/"
                                className={`hover:text-teal-600 transition ${currentPage === 'home' ? 'text-teal-600 font-semibold' : ''}`}
                            >
                                Home
                            </Link>
                            <Link
                                href="/queries"
                                className={`hover:text-teal-600 transition ${currentPage === 'queries' ? 'text-teal-600 font-semibold' : ''}`}
                            >
                                Queries
                            </Link>
                            <Link
                                href="/dashboard"
                                className={`hover:text-teal-600 transition ${currentPage === 'dashboard' ? 'text-teal-600 font-semibold' : ''}`}
                            >
                                Dashboard
                            </Link>
                        </>
                    )}
                </nav>

                {/* Login/User Info */}
                {!isAuthenticated && showLogin ? (
                    <button
                        onClick={onLoginClick}
                        className="login-btn bg-gradient-to-r from-cyan-500 to-blue-500 text-white px-6 py-2.5 rounded-full font-semibold shadow-lg"
                    >
                        Login
                    </button>
                ) : isAuthenticated ? (
                    <div className="flex items-center gap-4">
                        <span className="text-sm text-slate-600">
                            {user?.phoneNumber}
                        </span>
                        <button
                            onClick={logout}
                            className="text-sm text-slate-600 hover:text-teal-600 font-medium transition"
                        >
                            Logout
                        </button>
                    </div>
                ) : null}
            </div>
        </header>
    );
}
