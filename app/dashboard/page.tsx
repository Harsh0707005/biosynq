'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import UserDashboardLayout, { type UserDashboardData } from '@/components/dashboard/UserDashboardLayout';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';

export default function DashboardPage() {
    const { user, logout } = useAuth();
    const router = useRouter();
    const [data, setData] = useState<UserDashboardData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }

        const fetchDashboardData = async () => {
            try {
                const statusRes = await fetch('/api/ipd/status');
                if (statusRes.status === 401) {
                    router.push('/');
                    return;
                }
                if (!statusRes.ok) {
                    setError('Could not verify access. Please try again.');
                    return;
                }
                const statusJson = await statusRes.json();
                if (!ipdStateAllowsDashboard(statusJson.state)) {
                    router.replace('/funnel/48h');
                    return;
                }

                const res = await fetch('/api/dashboard');
                if (res.ok) {
                    const json = await res.json();
                    setData(json);
                    setError(null);
                } else if (res.status === 401) {
                    router.push('/');
                } else {
                    setError('Could not load your dashboard. Please try again.');
                }
            } catch {
                setError('Could not load your dashboard. Please try again.');
            } finally {
                setLoading(false);
            }
        };

        fetchDashboardData();
    }, [user, router]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#faf8f4]">
                <div className="animate-spin rounded-full h-12 w-12 border-2 border-forest border-t-transparent" />
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-[#faf8f4] px-4 text-center">
                <p className="text-ink-mid mb-4">{error || 'No data available.'}</p>
                <button
                    type="button"
                    onClick={async () => {
                        setLoading(true);
                        setError(null);
                        try {
                            const statusRes = await fetch('/api/ipd/status');
                            if (statusRes.status === 401) {
                                router.push('/');
                                return;
                            }
                            if (!statusRes.ok) {
                                setError('Could not verify access. Please try again.');
                                return;
                            }
                            const statusJson = await statusRes.json();
                            if (!ipdStateAllowsDashboard(statusJson.state)) {
                                router.replace('/funnel/48h');
                                return;
                            }
                            const res = await fetch('/api/dashboard');
                            if (res.ok) {
                                setData(await res.json());
                                setError(null);
                            } else if (res.status === 401) {
                                router.push('/');
                            } else {
                                setError('Could not load your dashboard. Please try again.');
                            }
                        } catch {
                            setError('Could not load your dashboard. Please try again.');
                        } finally {
                            setLoading(false);
                        }
                    }}
                    className="rounded-xl bg-forest text-white px-5 py-2.5 text-sm font-semibold"
                >
                    Retry
                </button>
            </div>
        );
    }

    return <UserDashboardLayout data={data} onLogout={() => logout()} />;
}
