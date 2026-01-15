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
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20">
            <div className="container mx-auto px-4 py-8 max-w-4xl">
                {/* Screen 19: Get More, Spend Less */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        Get More, Spend Less
                    </h1>
                </div>

                <div className="bg-white rounded-3xl shadow-xl p-8 mb-8">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b-2 border-slate-200">
                                <th className="text-left py-4 px-4 font-bold text-slate-900">Item</th>
                                <th className="text-right py-4 px-4 font-bold text-slate-900">Buying Separately</th>
                                <th className="text-right py-4 px-4 font-bold text-teal-600">With Uveraa</th>
                            </tr>
                        </thead>
                        <tbody>
                            {comparisonItems.map((row, idx) => (
                                <tr key={idx} className="border-b border-slate-100">
                                    <td className="py-4 px-4 text-slate-700">{row.item}</td>
                                    <td className="py-4 px-4 text-right text-slate-500">{row.separate}</td>
                                    <td className="py-4 px-4 text-right text-teal-600 font-semibold">
                                        <div className="flex items-center justify-end gap-2">
                                            <Check size={16} className="text-green-500" />
                                            {row.included}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            <tr className="border-t-2 border-slate-300 font-bold">
                                <td className="py-4 px-4 text-slate-900">Total</td>
                                <td className="py-4 px-4 text-right text-slate-500 line-through">₹3,700+</td>
                                <td className="py-4 px-4 text-right text-teal-600 text-xl">₹ 1,999</td>
                            </tr>
                        </tbody>
                    </table>

                    <div className="mt-6 p-4 bg-green-50 border-2 border-green-200 rounded-xl text-center">
                        <p className="text-green-900 font-bold text-lg">
                            You save 46% every month — with expert personalization included.
                        </p>
                    </div>
                </div>

                <button
                    onClick={() => router.push('/checkout/testimonials')}
                    className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                >
                    Hear From Others Like You <ArrowRight size={20} />
                </button>
            </div>
        </div>
    );
}

