'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

import Header from '@/components/Header';

export default function ReportPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [reportData, setReportData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.replace('/');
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
                    router.replace('/dashboard');
                }
            } catch (error) {
                console.error('Error fetching report:', error);
                // On error, redirect to dashboard
                router.replace('/dashboard');
            } finally {
                setLoading(false);
            }
        };

        fetchReport();
    }, [user, router, authLoading]);

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    if (loading || !reportData) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pb-12 md:pb-20 pt-20">
            <Header currentPage="dashboard" />
            <div className="container mx-auto px-4 sm:px-6 py-6 md:py-8 max-w-4xl">
                {/* Welcome Screen Only */}
                <div className="animate-fade-in">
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

                    <div className="flex flex-col gap-3 md:gap-4 mt-6 md:mt-8">
                        <button
                            onClick={() => router.push('/quiz/complete/funnel-analysis-report-generated')}
                            className="w-full py-3 md:py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-base md:text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
                        >
                            View Your Report →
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
            </div>
        </div>
    );
}
