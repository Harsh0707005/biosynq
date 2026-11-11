import type { Metadata } from 'next';
import AdminAgentPanel from '@/components/admin/AdminAgentPanel';

export const metadata: Metadata = { title: 'Agent' };

export default function AdminAgentPage() {
    return (
        <div className="max-w-3xl mx-auto space-y-4">
            <div>
                <h1 className="text-xl font-bold text-slate-900">Agent</h1>
                <p className="text-sm text-slate-500 mt-0.5">
                    The panel&apos;s operations, driven by a sentence. It runs the same endpoints the
                    buttons do, so the rules, the change log and the customer notifications all behave
                    exactly as they would if you clicked.
                </p>
            </div>
            <AdminAgentPanel />
        </div>
    );
}
