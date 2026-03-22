'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';

export default function Funnel48hPage() {
  const router = useRouter();
  const { user } = useAuth();

  useEffect(() => {
    if (!user) router.push('/');
  }, [user]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50">
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-[920px] text-center">
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
            Thanks — we’ve got everything we need
          </h1>
          <p className="text-slate-700 mt-4">
            Our doctor is analyzing and approving your case.
          </p>
          <p className="text-slate-600 mt-2">
            We will get back to you within <span className="font-semibold">48 hours</span>.
          </p>
        </div>
      </div>
    </div>
  );
}

