'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/Header';
import { ArrowRight, Zap, Moon, Leaf, Sparkles, Heart } from 'lucide-react';

export default function NutrientPackPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [reportData, setReportData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [boxOpen, setBoxOpen] = useState(false);

    useEffect(() => {
        if (authLoading) return;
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
    }, [user, authLoading]);

    // Animate box opening on mount
    useEffect(() => {
        const timer = setTimeout(() => {
            setBoxOpen(true);
        }, 500);
        return () => clearTimeout(timer);
    }, []);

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
    
    // Map nutrient categories to icons
    const getCategoryIcon = (category: string) => {
        if (category.includes('Energy')) return <Zap className="w-4 h-4 md:w-5 md:h-5 text-yellow-500" />;
        if (category.includes('Sleep') || category.includes('Stress')) return <Moon className="w-4 h-4 md:w-5 md:h-5 text-indigo-500" />;
        if (category.includes('Gut')) return <Leaf className="w-4 h-4 md:w-5 md:h-5 text-green-500" />;
        if (category.includes('Skin') || category.includes('Hair')) return <Sparkles className="w-4 h-4 md:w-5 md:h-5 text-pink-500" />;
        if (category.includes('Hormonal')) return <Heart className="w-4 h-4 md:w-5 md:h-5 text-red-500" />;
        return <Zap className="w-4 h-4 md:w-5 md:h-5 text-teal-500" />;
    };

    // Generate 30 days of sachets
    const sachets = Array.from({ length: 30 }, (_, i) => i + 1);

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-12 md:pb-20 overflow-x-hidden">
            <Header currentPage="dashboard" />
            <div className="container mx-auto px-4 sm:px-6 py-6 md:py-8 max-w-6xl">
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2 text-center">
                    Your Personalized 30-Day Nutrient Pack Is Ready
                </h2>
                <p className="text-center text-sm md:text-base text-slate-600 mb-6 md:mb-8 px-2">
                    Custom-designed for your symptoms, goals, lifestyle inputs & predicted deficiencies.
                </p>

                {/* Animated Box Opening */}
                <div className="flex justify-center mb-8">
                    <div className="relative w-full max-w-4xl">
                        {/* Box - Disappears when opened */}
                        {!boxOpen && (
                            <div className="flex justify-center">
                                <div className="w-48 h-48 md:w-64 md:h-64 bg-gradient-to-br from-teal-500 to-cyan-500 rounded-xl md:rounded-2xl shadow-2xl flex items-center justify-center animate-pulse">
                                    <div className="text-white text-center">
                                        <div className="text-4xl md:text-6xl mb-2">📦</div>
                                        <p className="font-bold text-base md:text-lg">30-Day Pack</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Sachets Grid - Appears when box opens */}
                        {boxOpen && (
                            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-10 gap-2 md:gap-3">
                                {sachets.map((day) => (
                                    <div
                                        key={day}
                                        className="bg-white rounded-lg md:rounded-xl shadow-lg border-2 border-teal-200 p-2 md:p-3 flex flex-col items-center justify-center hover:shadow-xl transition-all transform hover:-translate-y-1"
                                        style={{
                                            animation: `fadeInUp 0.5s ease-out forwards`,
                                            animationDelay: `${day * 15}ms`,
                                            opacity: 0,
                                        }}
                                    >
                                        <div className="text-[10px] md:text-xs font-bold text-teal-600 mb-1 md:mb-2">
                                            Day {day}
                                        </div>
                                        <div className="flex gap-0.5 md:gap-1 flex-wrap justify-center">
                                            {nutrientPlan.slice(0, 3).map((item: any, idx: number) => (
                                                <div key={idx} className="text-sm md:text-lg">
                                                    {getCategoryIcon(item.category)}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Prompt */}
                <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-5 md:p-8 border border-slate-100 mt-6 md:mt-8 mb-6 md:mb-8">
                    <p className="text-slate-700 text-center leading-relaxed text-sm md:text-lg">
                        Your daily sachet includes exactly what your body needs — already measured, already combined, no mixing or guesswork. Just one travel friendly packet a day.
                    </p>
                </div>

                {/* Next Button */}
                <div className="mt-6 md:mt-8">
                    <button
                        onClick={() => router.push('/checkout/routine')}
                        className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                    >
                        Next
                        <ArrowRight size={18} className="md:w-5 md:h-5" />
                    </button>
                </div>
            </div>

        </div>
    );
}

