import type { Metadata } from 'next';
import AdminShell from './AdminShell';
import './admin-theme.css';

export const metadata: Metadata = {
    title: {
        default: 'Admin | Uveraa',
        template: '%s | Admin – Uveraa',
    },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    // `admin-theme` is display: contents, so this wrapper adds no box and moves nothing.
    return (
        <div className="admin-theme">
            <AdminShell>{children}</AdminShell>
        </div>
    );
}
