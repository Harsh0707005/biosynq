import type { Metadata } from 'next';
import DoctorShell from './DoctorShell';

export const metadata: Metadata = {
    title: {
        default: 'Doctor Portal | Uveraa',
        template: '%s | Doctor – Uveraa',
    },
};

export default function DoctorLayout({ children }: { children: React.ReactNode }) {
    return <DoctorShell>{children}</DoctorShell>;
}
