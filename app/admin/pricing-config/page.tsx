import { redirect } from 'next/navigation';

export default function PricingConfigRedirect() {
    redirect('/admin/settings');
}
