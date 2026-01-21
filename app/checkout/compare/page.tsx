'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowRight, Check } from 'lucide-react';

export default function ComparePage() {
    const router = useRouter();
    const { user } = useAuth();

    useEffect(() => {
        if (!user) {
            router.push('/');
        }
    }, [user, router]);

    if (!user) return null;

    const comparisonItems = [
        { item: 'Blood marker Testing', separate: '₹ 1,299', included: 'Included' },
        { item: 'Nutritionist Assessment & support', separate: '₹ 2,000', included: 'Included' },
        { item: 'Omega-3', separate: '₹ 900', included: 'Included' },
        { item: 'Magnesium', separate: '₹ 600', included: 'Included' },
        { item: 'Vitamin D3', separate: '₹ 400', included: 'Included' },
        { item: 'B-Complex', separate: '₹ 450', included: 'Included' },
        { item: 'Zinc', separate: '₹ 250', included: 'Included' },
        { item: 'Probiotic', separate: '₹ 1,100', included: 'Included' },
    ];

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
                                    {comparisonItems.map((row, idx) => (
                                        <tr key={idx} className="border-b border-slate-100">
                                            <td className="py-3 md:py-4 px-3 md:px-4 text-slate-700 text-sm md:text-base">{row.item}</td>
                                            <td className="py-3 md:py-4 px-3 md:px-4 text-right text-slate-500 text-sm md:text-base whitespace-nowrap">{row.separate}</td>
                                            <td className="py-3 md:py-4 px-3 md:px-4 text-right text-teal-600 font-semibold text-sm md:text-base whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-2">
                                                    <Check size={14} className="md:w-4 md:h-4 text-green-500 shrink-0" />
                                                    <span>{row.included}</span>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    <tr className="border-t-2 border-slate-300 font-bold">
                                        <td className="py-3 md:py-4 px-3 md:px-4 text-slate-900 text-sm md:text-base">Total</td>
                                        <td className="py-3 md:py-4 px-3 md:px-4 text-right text-slate-500 line-through text-sm md:text-base whitespace-nowrap">₹3,700+</td>
                                        <td className="py-3 md:py-4 px-3 md:px-4 text-right text-teal-600 text-lg md:text-xl whitespace-nowrap">₹ 1,999</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="mt-4 md:mt-6 p-3 md:p-4 bg-green-50 border-2 border-green-200 rounded-xl text-center">
                        <p className="text-green-900 font-bold text-sm md:text-base lg:text-lg">
                            You save 46% every month — with expert personalization included.
                        </p>
                    </div>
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

