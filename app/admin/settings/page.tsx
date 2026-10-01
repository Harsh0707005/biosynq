import { Settings as SettingsIcon } from 'lucide-react';
import RapidShypPickupLocationSection from '@/components/admin/RapidShypPickupLocationSection';
import NimbusPostWarehouseSection from '@/components/admin/NimbusPostWarehouseSection';
import NimbusPostWebhookSection from '@/components/admin/NimbusPostWebhookSection';
import PricingConfigSection from '@/components/admin/PricingConfigSection';
import AdminNotificationsSection from '@/components/admin/AdminNotificationsSection';
import RecipientMessagePreferencesSection from '@/components/admin/RecipientMessagePreferencesSection';
import ShiprocketPickupLocationSection from '@/components/admin/ShiprocketPickupLocationSection';

export default function AdminSettingsPage() {
    return (
        <div className="max-w-3xl space-y-10">
            <div className="flex items-center gap-3">
                <SettingsIcon size={22} className="text-teal-600" />
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
                    <p className="text-slate-500 text-sm mt-0.5">Ops and pricing configuration for the whole platform.</p>
                </div>
            </div>

            <section className="space-y-10">
                <AdminNotificationsSection />
                <RecipientMessagePreferencesSection />
            </section>

            <hr className="border-slate-100" />

            <section>
                <RapidShypPickupLocationSection />
            </section>

            <hr className="border-slate-100" />

            <section>
                <NimbusPostWarehouseSection />
            </section>

            <hr className="border-slate-100" />

            <section>
                <ShiprocketPickupLocationSection />
            </section>

            <hr className="border-slate-100" />

            <section>
                <NimbusPostWebhookSection />
            </section>

            <hr className="border-slate-100" />

            <section>
                <PricingConfigSection />
            </section>
        </div>
    );
}
