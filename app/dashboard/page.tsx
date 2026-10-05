'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import UserDashboardLayout, { type UserDashboardData } from '@/components/dashboard/UserDashboardLayout';
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';

export default function DashboardPage() {
    const { user, logout, login, loading: authLoading } = useAuth();
    const router = useRouter();
    const [data, setData] = useState<UserDashboardData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchDashboardData = useCallback(
        async (opts?: { silent?: boolean }) => {
            if (!user) return;
            if (!opts?.silent) setLoading(true);
            try {
                // Single request — dashboard now includes routing state, no separate /api/ipd/status call needed
                const res = await fetch('/api/dashboard');
                if (res.status === 401) {
                    router.replace('/');
                    return;
                }
                if (!res.ok) {
                    setError('Could not load your dashboard. Please try again.');
                    return;
                }
                const json = await res.json();
                if (!json.allowsDashboard) {
                    if (!json.quizSubmitted) {
                        router.replace('/quiz');
                    } else if (json.bloodStep?.paid) {
                        // Package flow: the thank-you page covers every stage before a plan is
                        // released — the blood step, the rest of the questionnaire, and the
                        // wait while the clinical team reads it all.
                        router.replace(PLAN_THANK_YOU_PATH);
                    } else if (!json.bloodLab?.locked && !json.bloodTest?.isCompleted) {
                        router.replace('/funnel/blood-report');
                    } else {
                        router.replace('/funnel/48h');
                    }
                    return;
                }
                setData(json);
                setError(null);
            } catch {
                setError('Could not load your dashboard. Please try again.');
            } finally {
                if (!opts?.silent) setLoading(false);
            }
        },
        [user, router],
    );

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.replace('/');
            return;
        }
        setLoading(true);
        fetchDashboardData();
    }, [user, router, fetchDashboardData, authLoading]);

    if (authLoading || !user) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-2 border-t-transparent" style={{ borderColor: '#FF4800 transparent #FF4800 #FF4800' }} />
            </div>
        );
    }

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-2 border-t-transparent" style={{ borderColor: '#FF4800 transparent #FF4800 #FF4800' }} />
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-white px-4 text-center">
                <p className="text-ink-mid mb-4">{error || 'No data available.'}</p>
                <button
                    type="button"
                    onClick={() => {
                        setLoading(true);
                        setError(null);
                        fetchDashboardData();
                    }}
                    className="rounded-xl text-white px-5 py-2.5 text-sm font-semibold hover:opacity-90 transition"
                    style={{ background: '#111111' }}
                >
                    Retry
                </button>
            </div>
        );
    }

    return (
        <UserDashboardLayout
            data={data}
            onLogout={() => logout()}
            onPaymentSuccess={() => {
                setLoading(true);
                fetchDashboardData();
            }}
            onConsultationBooked={() => fetchDashboardData({ silent: true })}
            onDay1Started={() => fetchDashboardData({ silent: true })}
            onPhoneChanged={async (phoneNumber) => {
                if (user) {
                    login({ ...user, phoneNumber });
                }
                await fetchDashboardData({ silent: true });
            }}
        />
    );
}
