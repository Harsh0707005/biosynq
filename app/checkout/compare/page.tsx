'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowRight, Check, Loader2 } from 'lucide-react';

interface ComparisonItem {
    item: string;
    separatePrice: number;
    isFixedService?: boolean;
}

interface PricingData {
    price: number;
    tier: string;
    comparisonItems: ComparisonItem[] | null;
    totalSeparatePrice: number | null;
    savingsPercent: number | null;
    stackCount: number;
}

function formatPrice(amount: number): string {
    return `₹ ${amount.toLocaleString('en-IN')}`;
}

export default function ComparePage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [pricing, setPricing] = useState<PricingData | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/');
        }
    }, [user, router, authLoading]);

    useEffect(() => {
        const fetchPricing = async () => {
            try {
                const res = await fetch('/api/pricing/current');
                if (!res.ok) return;
                const data: PricingData = await res.json();
                setPricing(data);
            } catch (e) {
                console.error('Error fetching pricing:', e);
            } finally {
                setLoading(false);
            }
        };
        if (authLoading || !user) return;
        fetchPricing();
    }, [user, authLoading]);

    if (authLoading || !user) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-12 flex items-center justify-center">
                <Loader2 className="animate-spin text-teal-500" size={40} />
            </div>
        );
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-12 flex items-center justify-center">
                <Loader2 className="animate-spin text-teal-500" size={40} />
            </div>
        );
    }

    const items = pricing?.comparisonItems ?? [];
    const totalSeparate = pricing?.totalSeparatePrice ?? 0;
    const uveraaPrice = pricing?.price ?? 1999;
    const savingsPercent = pricing?.savingsPercent ?? (totalSeparate > 0 ? Math.round(((totalSeparate - uveraaPrice) / totalSeparate) * 100) : 0);

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-12 md:pb-20 overflow-x-hidden">
            <div className="container mx-auto px-4 sm:px-6 py-6 md:py-8 max-w-4xl">
                {/* Screen 19: Get More, Spend Less */}
                <div className="text-center mb-6 md:mb-8">
                    <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 mb-4">
                        Get More, Spend Less
                    </h1>
                </div>

                <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-4 md:p-8 mb-6 md:mb-8">
                    {/* Horizontal scroll container for mobile */}
                    <div className="overflow-x-auto -mx-4 md:mx-0">
                        <div className="inline-block min-w-full px-4 md:px-0">
                            <table className="w-full min-w-[600px] md:min-w-0">
                                <thead>
                                    <tr className="border-b-2 border-slate-200">
                                        <th className="text-left py-3 md:py-4 px-3 md:px-4 font-bold text-slate-900 text-sm md:text-base">Item</th>
                                        <th className="text-right py-3 md:py-4 px-3 md:px-4 font-bold text-slate-900 text-sm md:text-base whitespace-nowrap">Buying Separately</th>
                                        <th className="text-right py-3 md:py-4 px-3 md:px-4 font-bold text-teal-600 text-sm md:text-base whitespace-nowrap">With Uveraa</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((row, idx) => (
                                        <tr key={idx} className="border-b border-slate-100">
                                            <td className="py-3 md:py-4 px-3 md:px-4 text-slate-700 text-sm md:text-base">{row.item}</td>
                                            <td className="py-3 md:py-4 px-3 md:px-4 text-right text-slate-500 text-sm md:text-base whitespace-nowrap">
                                                {formatPrice(row.separatePrice)}
                                            </td>
                                            <td className="py-3 md:py-4 px-3 md:px-4 text-right text-teal-600 font-semibold text-sm md:text-base whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-2">
                                                    <Check size={14} className="md:w-4 md:h-4 text-green-500 shrink-0" />
                                                    <span>Included</span>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    <tr className="border-t-2 border-slate-300 font-bold">
                                        <td className="py-3 md:py-4 px-3 md:px-4 text-slate-900 text-sm md:text-base">Total</td>
                                        <td className="py-3 md:py-4 px-3 md:px-4 text-right text-slate-500 line-through text-sm md:text-base whitespace-nowrap">
                                            {totalSeparate > 0 ? formatPrice(totalSeparate) : '—'}
                                        </td>
                                        <td className="py-3 md:py-4 px-3 md:px-4 text-right text-teal-600 text-lg md:text-xl whitespace-nowrap">
                                            {formatPrice(uveraaPrice)}
                                            {pricing?.tier && (
                                                <span className="block text-xs font-normal text-slate-500 mt-0.5">{pricing.tier} tier</span>
                                            )}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {savingsPercent > 0 && (
                        <div className="mt-4 md:mt-6 p-3 md:p-4 bg-green-50 border-2 border-green-200 rounded-xl text-center">
                            <p className="text-green-900 font-bold text-sm md:text-base lg:text-lg">
                                You save {savingsPercent}% every month — with expert personalization included.
                            </p>
                        </div>
                    )}
                </div>

                <button
                    onClick={() => router.push('/checkout/testimonials')}
                    className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                >
                    Hear From Others Like You <ArrowRight size={18} className="md:w-5 md:h-5" />
                </button>
            </div>
        </div>
    );
}
