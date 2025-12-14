import Link from 'next/link';
import { Instagram, Twitter, Facebook, Linkedin, X } from 'lucide-react';

export default function Footer() {
    return (
        <footer className="bg-gradient-to-r from-cyan-50 via-blue-50 to-teal-50 py-16 border-t border-slate-200 shadow-[0_-10px_40px_rgba(0,200,255,0.15)]">
            <div className="container mx-auto px-6">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
                    {/* Brand */}
                    <div>
                        <h2 className="text-2xl font-extrabold bg-gradient-to-r from-cyan-500 to-blue-500 bg-clip-text text-transparent">
                            MediPortal
                        </h2>
                        <p className="mt-2 text-sm text-slate-600">
                            Your AI-powered health companion.
                        </p>
                    </div>

                    {/* Product */}
                    <div>
                        <h3 className="text-lg font-bold mb-3 text-slate-900">Product</h3>
                        <ul className="space-y-2">
                            <li>
                                <Link href="/#features" className="text-slate-600 hover:text-blue-500 transition text-sm">
                                    Features
                                </Link>
                            </li>
                            <li>
                                <Link href="/dashboard" className="text-slate-600 hover:text-blue-500 transition text-sm">
                                    Reports
                                </Link>
                            </li>
                            <li>
                                <Link href="/#assistant" className="text-slate-600 hover:text-blue-500 transition text-sm">
                                    AI Assistant
                                </Link>
                            </li>
                        </ul>
                    </div>

                    {/* Support */}
                    <div>
                        <h3 className="text-lg font-bold mb-3 text-slate-900">Support</h3>
                        <ul className="space-y-2">
                            <li>
                                <a href="#" className="text-slate-600 hover:text-blue-500 transition text-sm">
                                    Help Center
                                </a>
                            </li>
                            <li>
                                <Link href="/#contact" className="text-slate-600 hover:text-blue-500 transition text-sm">
                                    Contact
                                </Link>
                            </li>
                            <li>
                                <a href="#" className="text-slate-600 hover:text-blue-500 transition text-sm">
                                    Privacy Policy
                                </a>
                            </li>
                        </ul>
                    </div>

                    {/* Connect */}
                    <div>
                        <h3 className="text-lg font-bold mb-3 text-slate-900">Connect</h3>
                        <div className="flex gap-4 mt-4">
                            <div className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Instagram className="w-5 h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Twitter className="w-5 h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Facebook className="w-5 h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Linkedin className="w-5 h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-black group">
                                <X className="w-5 h-5 text-slate-900 group-hover:text-white" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bottom */}
                <div className="mt-10 text-center text-sm text-slate-500">
                    © 2025 MediPortal — All rights reserved.
                </div>
            </div>
        </footer>
    );
}
