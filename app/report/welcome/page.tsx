'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/Header';
import { ArrowRight } from 'lucide-react';

export default function ReportWelcomePage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [loading, setLoading] = useState(true);
    const [userName, setUserName] = useState('');

    useEffect(() => {
        const initializePage = async () => {
            if (authLoading) return;
            if (!user) {
                router.push('/');
                return;
            }

            // Get name from user
            if (user.name) {
                setUserName(user.name);
            } else {
                // Try to fetch from API
                try {
                    const response = await fetch('/api/auth/session');
                    if (response.ok) {
                        const data = await response.json();
                        if (data.user?.name) {
                            setUserName(data.user.name);
                        }
                    }
                } catch (error) {
                    console.error('Error fetching user data:', error);
                }
            }

            // Verify report exists before showing page
            try {
                const reportResponse = await fetch('/api/report/latest');
                if (!reportResponse.ok) {
                    // If no report, redirect to dashboard instead of quiz to avoid loops
                    router.push('/dashboard');
                    return;
                }
            } catch (error) {
                console.error('Error checking report:', error);
                // On error, redirect to dashboard
                router.push('/dashboard');
            }

            setLoading(false);
        };

        initializePage();
    }, [user, authLoading, router]);

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
            </div>
        );
    }

    if (loading) {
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
                <div className="bg-white rounded-3xl shadow-xl p-12 text-center">
                    <h1 className="text-4xl font-bold text-slate-900 mb-4">
                        Welcome, {userName || 'there'}
                    </h1>
                    <p className="text-2xl text-teal-600 font-semibold mb-2">
                        Your Primary Personalized Report Is Ready
                    </p>
                    <p className="text-slate-600 mb-8">
                        These insights are based on your lifestyle and symptom inputs.
                    </p>
                    
                    <button
                        onClick={() => router.push('/quiz/complete/funnel-analysis-report-generated')}
                        className="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
                    >
                        View Your Report
                        <ArrowRight size={20} />
                    </button>
                </div>
            </div>
        </div>
    );
}

