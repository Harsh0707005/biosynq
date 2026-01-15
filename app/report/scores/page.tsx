'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import BodyScoreOverview from '@/components/report/BodyScoreOverview';
import Header from '@/components/Header';
import { ArrowRight } from 'lucide-react';

export default function ReportScoresPage() {
    const router = useRouter();
    const { user } = useAuth();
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
    }, [user]); // router is stable in Next.js App Router

    if (loading || !reportData) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20">
            <Header currentPage="dashboard" />
            <div className="container mx-auto px-4 py-8 max-w-4xl">
                <h2 className="text-3xl font-bold text-slate-900 mb-8 text-center">
                    Your Body Score Overview
                </h2>
                
                <BodyScoreOverview scores={reportData.scores} />

                <div className="mt-8">
                    <button
                        onClick={() => router.push('/report/nutrient-plan')}
                        className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                    >
                        Click here to get your personal nutrient plan
                        <ArrowRight size={20} />
                    </button>
                </div>
            </div>
        </div>
    );
}

