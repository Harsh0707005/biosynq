'use client';

import { useParams, useRouter } from 'next/navigation';
import AdminIPDViewer from '@/components/admin/AdminIPDViewer';

export default function AdminIPDDetailPage() {
    const params = useParams();
    const router = useRouter();
    const id = params.id as string;

    return (
        <AdminIPDViewer
            ipdId={id}
            onBack={() => router.push('/admin/ipds')}
            onNavigateToIpd={(newId) => router.push(`/admin/ipds/${newId}`)}
        />
    );
}
