'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import DeficiencyPatterns from '@/components/report/DeficiencyPatterns';
import BodyScoreOverview from '@/components/report/BodyScoreOverview';
import NutrientPlanCards from '@/components/report/NutrientPlanCards';

import Header from '@/components/Header';

export default function ReportPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [reportData, setReportData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [currentScreen, setCurrentScreen] = useState(1); // 1=Intro/Deficiency, 2=Scores, 3=Plan

    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }

        // Fetch report data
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
    }, [user, router]);

    if (loading || !reportData) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    const handleNext = () => {
        if (currentScreen < 3) {
            setCurrentScreen(prev => prev + 1);
            window.scrollTo(0, 0);
        } else {
            // Proceed to checkout/next steps (Phase 2)
            router.push('/checkout');
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pb-12 md:pb-20 pt-20">
            <Header currentPage="dashboard" />
            <div className="container mx-auto px-4 sm:px-6 py-6 md:py-8 max-w-4xl">

                {/* Screen 1: Welcome & Deficiencies */}
                {currentScreen === 1 && (
                    <div className="animate-fade-in">
                        {/* Screen 13: Welcome */}
                        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-8 mb-6 md:mb-8 text-center bg-opacity-80 backdrop-blur-md">
                            <h1 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2 break-words">
                                Welcome, {reportData.userName}
                            </h1>
                            <p className="text-base md:text-lg text-teal-600 font-medium mb-1">
                                Your Primary Personalized Report Is Ready
                            </p>
                            <p className="text-xs md:text-sm text-slate-500">
                                These insights are based on your lifestyle and symptom inputs.
                            </p>
                        </div>

                        {/* Screen 14: Deficiency Patterns */}
                        <DeficiencyPatterns deficiencies={reportData.deficiencies} />

                        <div className="flex flex-col gap-3 md:gap-4 mt-6 md:mt-8">
                            <button
                                onClick={handleNext}
                                className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
                            >
                                Click here to know your body score →
                            </button>

                            <a
                                href="/api/report/download"
                                target="_blank"
                                className="w-full py-2.5 md:py-3 bg-white border-2 border-teal-500 text-teal-600 rounded-full font-bold text-base md:text-lg text-center shadow-sm hover:bg-teal-50 transition-all"
                            >
                                Download PDF Report 📄
                            </a>
                        </div>
                    </div>
                )}

                {/* Screen 2: Body Scores */}
                {currentScreen === 2 && (
                    <div className="animate-fade-in">
                        <BodyScoreOverview scores={reportData.scores} />

                        <button
                            onClick={handleNext}
                            className="w-full mt-6 md:mt-8 py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
                        >
                            Get your personal nutrient plan →
                        </button>
                    </div>
                )}

                {/* Screen 3: Nutrient Plan */}
                {currentScreen === 3 && (
                    <div className="animate-fade-in">
                        <h2 className="text-2xl sm:text-3xl font-bold text-center text-slate-800 mb-2">
                            Your Personalized Nutrient Plan
                        </h2>
                        <p className="text-center text-sm md:text-base text-slate-600 mb-6 md:mb-8">
                            Based on your lifestyle, goals, and deficiencies
                        </p>

                        <NutrientPlanCards plan={reportData.nutrientPlan} />

                        <div className="mt-6 md:mt-8 bg-blue-50 border border-blue-200 rounded-xl p-4 md:p-6 mb-6 md:mb-8">
                            <p className="text-sm md:text-base text-blue-900 font-medium text-center">
                                Dear {reportData.userName}, this is your preliminary plan based on your lifestyle data.
                                Your exact dosing and final composition will be refined after your blood test.
                            </p>
                        </div>

                        {/* Link to checkout flow */}
                        <button
                            onClick={() => router.push('/checkout/kit-preview')}
                            className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
                        >
                            Unlock Full Plan + 30-Day Kit →
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
