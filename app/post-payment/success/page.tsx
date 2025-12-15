'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { CheckCircle, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export default function PaymentSuccessPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [countdown, setCountdown] = useState(5);

    useEffect(() => {
        if (!user) {
            // fallback if auth lost, but usually session cookie persists
        }

        // Auto-redirect to dashboard placeholder or next step
        // For now, let's just stay here or have a button
    }, [user]);

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-xl p-8 max-w-lg w-full text-center">
                <div className="mx-auto w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6">
                    <CheckCircle size={40} className="text-green-600" />
                </div>

                <h1 className="text-3xl font-bold text-slate-800 mb-2">Payment Successful!</h1>
                <p className="text-slate-500 mb-8">
                    Welcome to the MediPortal family. Your health transformation journey begins now.
                </p>

                <div className="bg-slate-50 rounded-xl p-6 mb-8 text-left border border-slate-100">
                    <h3 className="font-bold text-slate-800 mb-4 border-b pb-2">Next Steps:</h3>
                    <ul className="space-y-3">
                        <li className="flex items-center gap-3 text-slate-600">
                            <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 font-bold flex items-center justify-center text-xs">1</span>
                            Check your WhatsApp for order confirmation
                        </li>
                        <li className="flex items-center gap-3 text-slate-600 hover:text-teal-600 transition-colors">
                            <Link href="/blood-test" className="flex items-center gap-3 w-full">
                                <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 font-bold flex items-center justify-center text-xs">2</span>
                                Schedule your blood test pickup →
                            </Link>
                        </li>
                        <li className="flex items-center gap-3 text-slate-600 hover:text-teal-600 transition-colors">
                            <Link href="/post-payment/questionnaire" className="flex items-center gap-3 w-full">
                                <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 font-bold flex items-center justify-center text-xs">3</span>
                                Complete your secondary health profile →
                            </Link>
                        </li>
                    </ul>
                </div>

                <Link
                    href="/dashboard"
                    className="w-full block py-4 bg-teal-600 text-white rounded-full font-bold shadow-lg hover:bg-teal-700 transition-all flex items-center justify-center gap-2"
                >
                    Go to Dashboard <ArrowRight size={20} />
                </Link>
            </div>
        </div>
    );
}
