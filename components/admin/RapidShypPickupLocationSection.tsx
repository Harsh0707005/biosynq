'use client';

import { useCallback, useEffect, useState } from 'react';
import { Truck, Save, AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface PickupSettings {
  addressName: string;
  contactName: string;
  contactPhone: string;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  pincode: string;
  gstin: string | null;
  pickupLocationName: string | null;
  registeredAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

const EMPTY_FORM = {
  addressName: '',
  contactName: '',
  contactPhone: '',
  email: '',
  addressLine1: '',
  addressLine2: '',
  pincode: '',
  gstin: '',
};

export default function RapidShypPickupLocationSection() {
  const [settings, setSettings] = useState<PickupSettings | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/rapidshyp-pickup-location');
      const data = await res.json() as { settings: PickupSettings | null };
      if (!res.ok) throw new Error('Failed to load');
      setSettings(data.settings);
      if (data.settings) {
        setForm({
          addressName: data.settings.addressName,
          contactName: data.settings.contactName,
          contactPhone: data.settings.contactPhone,
          email: data.settings.email ?? '',
          addressLine1: data.settings.addressLine1,
          addressLine2: data.settings.addressLine2 ?? '',
          pincode: data.settings.pincode,
          gstin: data.settings.gstin ?? '',
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/rapidshyp-pickup-location', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      setSettings(data.settings ?? null);
      if (!res.ok) throw new Error(data?.error || 'RapidShyp rejected the pickup location');
      setSuccess(`Registered with RapidShyp as "${data.settings.pickupLocationName}". Bookings will use this location.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const isRegistered = Boolean(settings?.pickupLocationName);

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Truck size={20} className="text-teal-600" />
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Pickup Location (RapidShyp)</h2>
          <p className="text-sm text-slate-500">The warehouse address RapidShyp collects kit shipments from.</p>
        </div>
      </div>

      {/* Status banner */}
      <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 mb-6 text-sm ${
        isRegistered
          ? 'bg-teal-50 border-teal-200 text-teal-800'
          : 'bg-amber-50 border-amber-200 text-amber-800'
      }`}>
        <Info size={16} className="mt-0.5 shrink-0" />
        <div>
          {isRegistered ? (
            <>
              <span className="font-semibold">Registered with RapidShyp</span> as &quot;{settings?.pickupLocationName}&quot;.
              {settings?.registeredAt && (
                <span className="ml-1">
                  Since {new Date(settings.registeredAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.
                </span>
              )}
              {' '}Courier bookings will use this address.
            </>
          ) : (
            <>
              <span className="font-semibold">Not configured yet.</span> RapidShyp bookings from the ops panel will fail until a pickup location is registered here.
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 mb-4 text-sm text-red-700">
          <AlertCircle size={15} />
          {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 mb-4 text-sm text-green-700">
          <CheckCircle2 size={15} />
          {success}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            <div className="px-5 py-4 border-b border-slate-100 sm:border-b-0">
              <label className="text-sm font-medium text-slate-700 block mb-1">Location Label</label>
              <p className="text-xs text-slate-400 mb-2">
                Unique name RapidShyp will identify this warehouse by. Max 20 characters.
              </p>
              <input
                required
                maxLength={20}
                value={form.addressName}
                onChange={(e) => setForm((p) => ({ ...p, addressName: e.target.value.slice(0, 20) }))}
                placeholder="Uveraa Warehouse"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
              <p className="text-[10px] text-slate-400 mt-1 text-right">{form.addressName.length}/20</p>
            </div>
            <div className="px-5 py-4 border-b border-slate-100 sm:border-b-0">
              <label className="text-sm font-medium text-slate-700 block mb-1">Contact Name</label>
              <p className="text-xs text-slate-400 mb-2">
                Person the courier can contact at pickup. RapidShyp only accepts alphabets here — no numbers or punctuation.
              </p>
              <input
                required
                value={form.contactName}
                onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))}
                placeholder="Ramesh Kumar"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
            <div className="px-5 py-4 border-b border-slate-100 sm:border-b-0">
              <label className="text-sm font-medium text-slate-700 block mb-1">Contact Phone</label>
              <p className="text-xs text-slate-400 mb-2">10-digit Indian mobile number.</p>
              <input
                required
                value={form.contactPhone}
                onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
                placeholder="9876543210"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
            <div className="px-5 py-4 border-b border-slate-100 sm:border-b-0">
              <label className="text-sm font-medium text-slate-700 block mb-1">Email</label>
              <p className="text-xs text-slate-400 mb-2">
                For pickup-related notifications. RapidShyp requires this despite listing it as optional.
              </p>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="ops@uveraa.com"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
            <div className="px-5 py-4 border-b border-slate-100 sm:border-b-0">
              <label className="text-sm font-medium text-slate-700 block mb-1">Address Line 1</label>
              <p className="text-xs text-slate-400 mb-2">3–100 characters.</p>
              <input
                required
                value={form.addressLine1}
                onChange={(e) => setForm((p) => ({ ...p, addressLine1: e.target.value }))}
                placeholder="Plot 12, Industrial Area"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
            <div className="px-5 py-4 border-b border-slate-100 sm:border-b-0">
              <label className="text-sm font-medium text-slate-700 block mb-1">Address Line 2 (optional)</label>
              <p className="text-xs text-slate-400 mb-2">Landmark, area, etc.</p>
              <input
                value={form.addressLine2}
                onChange={(e) => setForm((p) => ({ ...p, addressLine2: e.target.value }))}
                placeholder="Near Metro Station"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
            <div className="px-5 py-4">
              <label className="text-sm font-medium text-slate-700 block mb-1">Pincode</label>
              <p className="text-xs text-slate-400 mb-2">6-digit pickup pincode.</p>
              <input
                required
                value={form.pincode}
                onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                placeholder="560034"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
            <div className="px-5 py-4">
              <label className="text-sm font-medium text-slate-700 block mb-1">GSTIN (optional)</label>
              <p className="text-xs text-slate-400 mb-2">If registered for GST.</p>
              <input
                value={form.gstin}
                onChange={(e) => setForm((p) => ({ ...p, gstin: e.target.value }))}
                placeholder="29ABCDE1234F1Z5"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
        >
          <Save size={15} />
          {saving ? 'Registering with RapidShyp…' : isRegistered ? 'Update & Re-register' : 'Save & Register with RapidShyp'}
        </button>
        {isRegistered && (
          <p className="text-xs text-slate-400">
            Changing the Location Label registers a new pickup location with RapidShyp rather than editing the existing one.
          </p>
        )}
      </form>
    </div>
  );
}
