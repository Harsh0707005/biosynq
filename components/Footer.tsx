import Link from 'next/link';
import Image from 'next/image';
import { Instagram, Twitter, Facebook, Linkedin, X } from 'lucide-react';

export default function Footer() {
    return (
        <footer className="bg-gradient-to-r from-cyan-50 via-blue-50 to-teal-50 py-8 md:py-16 border-t border-slate-200 shadow-[0_-10px_40px_rgba(0,200,255,0.15)]">
            <div className="container mx-auto px-4 sm:px-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 md:gap-10">
                    {/* Brand */}
                    <div className="sm:col-span-2 md:col-span-1">
                        <Image
                            src="/uveraa-logo.png"
                            alt="Uveraa logo"
                            width={176}
                            height={50}
                            className="h-9 md:h-10 w-auto"
                        />
                        <p className="mt-2 text-xs md:text-sm text-slate-600">
                            Your AI-powered health companion.
                        </p>
                    </div>

                    {/* Product */}
                    <div>
                        <h3 className="text-base md:text-lg font-bold mb-2 md:mb-3 text-slate-900">Product</h3>
                        <ul className="space-y-1.5 md:space-y-2">
                            <li>
                                <Link href="/#features" className="text-slate-600 hover:text-blue-500 transition text-xs md:text-sm">
                                    Features
                                </Link>
                            </li>
                            <li>
                                <Link href="/dashboard" className="text-slate-600 hover:text-blue-500 transition text-xs md:text-sm">
                                    Reports
                                </Link>
                            </li>
                            <li>
                                <Link href="/#assistant" className="text-slate-600 hover:text-blue-500 transition text-xs md:text-sm">
                                    AI Assistant
                                </Link>
                            </li>
                        </ul>
                    </div>

                    {/* Support */}
                    <div>
                        <h3 className="text-base md:text-lg font-bold mb-2 md:mb-3 text-slate-900">Support</h3>
                        <ul className="space-y-1.5 md:space-y-2">
                            <li>
                                <a href="#" className="text-slate-600 hover:text-blue-500 transition text-xs md:text-sm">
                                    Help Center
                                </a>
                            </li>
                            <li>
                                <Link href="/#contact" className="text-slate-600 hover:text-blue-500 transition text-xs md:text-sm">
                                    Contact
                                </Link>
                            </li>
                            <li>
                                <a href="#" className="text-slate-600 hover:text-blue-500 transition text-xs md:text-sm">
                                    Privacy Policy
                                </a>
                            </li>
                        </ul>
                    </div>

                    {/* Connect */}
                    <div>
                        <h3 className="text-base md:text-lg font-bold mb-2 md:mb-3 text-slate-900">Connect</h3>
                        <div className="flex gap-3 md:gap-4 mt-3 md:mt-4">
                            <div className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Instagram className="w-4 h-4 md:w-5 md:h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Twitter className="w-4 h-4 md:w-5 md:h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Facebook className="w-4 h-4 md:w-5 md:h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-500 group">
                                <Linkedin className="w-4 h-4 md:w-5 md:h-5 text-slate-900 group-hover:text-white" />
                            </div>
                            <div className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white/85 shadow-md hover:shadow-lg hover:-translate-y-1 transition cursor-pointer hover:bg-black group">
                                <X className="w-4 h-4 md:w-5 md:h-5 text-slate-900 group-hover:text-white" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bottom */}
                <div className="mt-6 md:mt-10 text-center text-xs md:text-sm text-slate-500">
                    © 2026 Uveraa — All rights reserved.
                </div>
            </div>
        </footer>
    );
}
