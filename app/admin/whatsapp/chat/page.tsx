import { WhatsAppAdminScreen } from '@/app/admin/whatsapp/page';

export default async function AdminWhatsAppChatPage({
    searchParams,
}: {
    searchParams: Promise<{ phone?: string }>;
}) {
    const { phone } = await searchParams;
    return <WhatsAppAdminScreen forcedTab="chat" initialPhone={phone} />;
}
