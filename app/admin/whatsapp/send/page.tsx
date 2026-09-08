import { WhatsAppAdminScreen } from '@/app/admin/whatsapp/page';

export default async function AdminWhatsAppSendTabPage({
    searchParams,
}: {
    searchParams: Promise<{ template?: string }>;
}) {
    const params = await searchParams;
    const initialTemplateName = typeof params.template === 'string' ? params.template.trim() : undefined;
    return <WhatsAppAdminScreen forcedTab="send" initialTemplateName={initialTemplateName || undefined} />;
}
