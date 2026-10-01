'use client';

import { useCallback, useEffect, useState } from 'react';
import { Truck, Save, AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface PickupSettings {
    pickupLocationName: string | null;
    pickupLocationId: string | null;
    pincode: string | null;
    city: string | null;
    state: string | null;
    selectedAt: string | null;
    lastError: string | null;
    updatedAt: string;
}

interface PickupLocation {
    id: string;
    name: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    phone: string;
    contactName: string;
    isPrimary: boolean;
}

/**
 * Which Shiprocket pickup location we ship from. Locations themselves are created in the
 * Shiprocket dashboard; this only records the one bookings should use, and its pincode, which
 * is also the origin for rate quotes.
 */
export default function ShiprocketPickupLocationSection() {
    const [settings, setSettings] = useState<PickupSettings | null>(null);
    const [locations, setLocations] = useState<PickupLocation[]>([]);
    const [listError, setListError] = useState<string | null>(null);
    const [selectedName, setSelectedName] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/shiprocket-pickup-location');
            const data = (await res.json()) as {
                settings: PickupSettings | null;
                locations: PickupLocation[];
                listError?: string | null;
            };
            if (!res.ok) throw new Error('Failed to load');
            setSettings(data.settings);
            setLocations(data.locations ?? []);
            setListError(data.listError ?? null);
            if (data.settings?.pickupLocationName) setSelectedName(data.settings.pickupLocationName);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Load failed');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    async function save(location: PickupLocation) {
        setSaving(true);
        setError(null);
        setSuccess(null);
        try {
            const res = await fetch('/api/admin/shiprocket-pickup-location', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pickupLocationName: location.name,
                    pickupLocationId: location.id,
                    pincode: location.pincode,
                    city: location.city,
                    state: location.state,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Could not save pickup location');
            setSettings(data.settings ?? null);
            setSelectedName(location.name);
            setSuccess(`Shiprocket bookings will collect from "${location.name}".`);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Save failed');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start gap-3">
                <Truck size={18} className="mt-0.5 shrink-0 text-slate-500" />
                <div className="min-w-0 flex-1">
                    <h2 className="text-base font-semibold text-slate-900">Shiprocket pickup location</h2>
                    <p className="mt-1 text-sm text-slate-500">
                        Bookings are collected from this address, and shipping rates are quoted from its
                        pincode. Add or edit locations in the Shiprocket dashboard, then pick one here.
                    </p>

                    {loading ? (
                        <p className="mt-4 text-sm text-slate-400">Loading…</p>
                    ) : (
                        <>
                            {settings?.pickupLocationName ? (
                                <p className="mt-4 flex items-center gap-2 text-sm text-slate-700">
                                    <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
                                    Currently shipping from{' '}
                                    <strong className="font-semibold">{settings.pickupLocationName}</strong>
                                    {settings.pincode ? ` · ${settings.pincode}` : ''}
                                </p>
                            ) : (
                                <p className="mt-4 flex items-center gap-2 text-sm text-amber-700">
                                    <Info size={15} className="shrink-0" />
                                    No pickup location selected yet — Shiprocket bookings will fail until one is.
                                </p>
                            )}

                            {listError && (
                                <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                                    <AlertCircle size={14} className="mt-0.5 shrink-0" />
                                    {listError}
                                </p>
                            )}

                            <ul className="mt-4 space-y-2">
                                {locations.map((location) => {
                                    const isSelected = location.name === selectedName;
                                    return (
                                        <li
                                            key={location.id || location.name}
                                            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5 ${
                                                isSelected ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200'
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-slate-900">
                                                    {location.name}
                                                    {location.isPrimary && (
                                                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-500">
                                                            primary
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 text-xs text-slate-500">
                                                    {[location.address, location.city, location.state, location.pincode]
                                                        .filter(Boolean)
                                                        .join(', ')}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => save(location)}
                                                disabled={saving || isSelected}
                                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                                            >
                                                <Save size={13} />
                                                {isSelected ? 'In use' : 'Use this'}
                                            </button>
                                        </li>
                                    );
                                })}
                                {locations.length === 0 && !listError && (
                                    <li className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-400">
                                        No pickup locations on this Shiprocket account yet.
                                    </li>
                                )}
                            </ul>

                            {error && (
                                <p className="mt-3 flex items-start gap-2 text-xs text-red-600">
                                    <AlertCircle size={14} className="mt-0.5 shrink-0" />
                                    {error}
                                </p>
                            )}
                            {success && (
                                <p className="mt-3 flex items-start gap-2 text-xs text-emerald-700">
                                    <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                                    {success}
                                </p>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
