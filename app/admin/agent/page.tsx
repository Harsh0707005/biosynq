import type { Metadata } from 'next';
import AdminAgentPanel from '@/components/admin/AdminAgentPanel';

export const metadata: Metadata = { title: 'Agent' };

/**
 * The agent gets the whole pane. It is a console you work in rather than a page you read, so a
 * heading and a paragraph above it would repeat the breadcrumb and steal height from the
 * transcript. The window spans the pane; the reading column inside it does not, because chat set
 * two thousand pixels wide is unreadable.
 */
export default function AdminAgentPage() {
    return (
        <div className="h-full">
            <AdminAgentPanel />
        </div>
    );
}
