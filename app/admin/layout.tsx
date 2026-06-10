import type { Metadata } from 'next';
import AdminShell from './AdminShell';

export const metadata: Metadata = {
    title: {
        default: 'Admin | Uveraa',
        template: '%s | Admin – Uveraa',
    },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return <AdminShell>{children}</AdminShell>;
}
