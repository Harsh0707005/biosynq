'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/Header';
import { ArrowRight } from 'lucide-react';

export default function NutrientPlanPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [reportData, setReportData] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }

        const fetchReport = async () => {
            try {
                const response = await fetch('/api/report/latest');
                if (response.ok) {
                    const data = await response.json();
                    setReportData(data);
                } else {
                    // If no report, redirect to dashboard instead of quiz to avoid loops
                    router.push('/dashboard');
                }
            } catch (error) {
                console.error('Error fetching report:', error);
                // On error, redirect to dashboard
                router.push('/dashboard');
            } finally {
                setLoading(false);
            }
        };

        fetchReport();
    }, [user, authLoading]); // router is stable in Next.js App Router

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    if (loading || !reportData) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    const nutrientPlan = reportData.nutrientPlan || [];
    const userName = user?.name || 'there';

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20 overflow-x-hidden">
            <Header currentPage="dashboard" />
            <div className="container mx-auto px-4 py-8 max-w-6xl overflow-x-hidden">
                <h2 className="text-3xl font-bold text-slate-900 mb-2 text-center">
                    Your Personalized Nutrient Plan (Preliminary)
                </h2>
                <p className="text-center text-slate-600 mb-8">
                    "What You Need"
                </p>
                
                {/* Nutrient Plan Cards - Grid layout */}
                <div className="mb-8 grid grid-cols-1 md:grid-cols-2 gap-6 overflow-x-hidden">
                    {nutrientPlan.map((item: any, index: number) => (
                        <div
                            key={index}
                            className="bg-white rounded-3xl shadow-lg border border-slate-100 p-6 flex flex-col w-full"
                        >
                            <div className="flex items-center gap-3 mb-4">
                                <span className="text-3xl bg-slate-50 p-3 rounded-2xl">{item.icon}</span>
                                <h3 className="font-bold text-slate-900 leading-tight">
                                    {item.category}
                                </h3>
                            </div>

                            <div className="mb-4 bg-teal-50 rounded-xl p-3 border border-teal-100">
                                <p className="text-xs font-bold text-teal-800 uppercase mb-1">Supplements</p>
                                <p className="font-semibold text-teal-900 break-words">
                                    {item.supplements.join(', ')}
                                </p>
                            </div>

                            <div className="mb-4 flex-1">
                                <p className="text-xs font-bold text-slate-500 uppercase mb-1">Why</p>
                                <p className="text-slate-700 text-sm break-words">
                                    {item.why}
                                </p>
                            </div>

                            <div className="flex items-center gap-2 text-slate-500 bg-slate-50 py-2 px-3 rounded-lg text-xs font-medium mt-auto">
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                                <span>{item.timeline}</span>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Personalized Message */}
                <div className="bg-white rounded-3xl shadow-xl p-8 border border-slate-100 mt-8">
                    <p className="text-slate-700 text-center leading-relaxed">
                        <span className="font-semibold">Dear {userName}</span> — This is your preliminary plan based on your lifestyle data. Your exact dosing and final composition will be refined after your blood test.
                    </p>
                </div>

                {/* Unlock Button */}
                <div className="mt-8">
                    <button
                        onClick={() => router.push('/checkout/kit-preview')}
                        className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                    >
                        Unlock Full Plan + 30-Day Kit
                        <ArrowRight size={20} />
                    </button>
                </div>
            </div>
        </div>
    );
}

