'use client';

import { useCallback, useEffect, useState } from 'react';
import { Warehouse, Save, AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface WarehouseSettings {
  warehouseId: string | null;
  warehouseName: string | null;
  selectedAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

interface WarehouseOption {
  warehouseId: string;
  name: string;
  address?: Record<string, unknown> | null;
}

export default function NimbusPostWarehouseSection() {
  const [settings, setSettings] = useState<WarehouseSettings | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [manualId, setManualId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/nimbuspost-warehouse');
      const data = await res.json() as {
        settings: WarehouseSettings | null;
        warehouses: WarehouseOption[];
        listError?: string | null;
      };
      if (!res.ok) throw new Error('Failed to load');
      setSettings(data.settings);
      setWarehouses(data.warehouses ?? []);
      setListError(data.listError ?? null);
      if (data.settings?.warehouseId) {
        setSelectedId(data.settings.warehouseId);
        setManualId(data.settings.warehouseId);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveWarehouse(warehouseId: string, warehouseName?: string) {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/nimbuspost-warehouse', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ warehouseId, warehouseName }),
      });
      const data = await res.json();
      setSettings(data.settings ?? null);
      if (!res.ok) throw new Error(data?.error || 'Could not save warehouse');
      setSelectedId(warehouseId);
      setManualId(warehouseId);
      setSuccess(`NimbusPost bookings will use warehouse "${data.settings.warehouseName ?? warehouseId}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleSelectSave(e: React.FormEvent) {
    e.preventDefault();
    const fromList = warehouses.find((w) => w.warehouseId === selectedId);
    const warehouseId = selectedId || manualId.trim();
    if (!warehouseId) {
      setError('Select or enter a warehouse ID.');
      return;
    }
    await saveWarehouse(warehouseId, fromList?.name);
  }

  async function handleManualSave(e: React.FormEvent) {
    e.preventDefault();
    const warehouseId = manualId.trim();
    if (!warehouseId) {
      setError('Enter a warehouse ID.');
      return;
    }
    const fromList = warehouses.find((w) => w.warehouseId === warehouseId);
    await saveWarehouse(warehouseId, fromList?.name);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const isConfigured = Boolean(settings?.warehouseId);

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Warehouse size={20} className="text-teal-600" />
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Warehouse (NimbusPost)</h2>
          <p className="text-sm text-slate-500">
            Pickup warehouse NimbusPost uses when ops books a courier. Create warehouses in the NimbusPost dashboard if none appear here.
          </p>
        </div>
      </div>

      <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 mb-6 text-sm ${
        isConfigured
          ? 'bg-teal-50 border-teal-200 text-teal-800'
          : 'bg-amber-50 border-amber-200 text-amber-800'
      }`}>
        <Info size={16} className="mt-0.5 shrink-0" />
        <div>
          {isConfigured ? (
            <>
              <span className="font-semibold">Configured</span> as &quot;{settings?.warehouseName}&quot;
              <span className="font-mono text-xs ml-1">({settings?.warehouseId})</span>.
              {settings?.selectedAt && (
                <span className="ml-1">
                  Since {new Date(settings.selectedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.
                </span>
              )}
            </>
          ) : (
            <>
              <span className="font-semibold">Not configured yet.</span> NimbusPost bookings from the ops panel will fail until a warehouse is selected here.
            </>
          )}
        </div>
      </div>

      {listError && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 mb-4 text-sm text-amber-800">
          <AlertCircle size={15} />
          Could not load warehouses from NimbusPost: {listError}. You can still paste a warehouse ID manually.
        </div>
      )}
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

      {warehouses.length > 0 && (
        <form onSubmit={handleSelectSave} className="space-y-4 mb-6">
          <div className="bg-white rounded-2xl border border-slate-100 px-5 py-4">
            <label className="text-sm font-medium text-slate-700 block mb-1">Select warehouse</label>
            <p className="text-xs text-slate-400 mb-2">Loaded from your NimbusPost account.</p>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setManualId(e.target.value);
              }}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
            >
              <option value="">Choose a warehouse…</option>
              {warehouses.map((w) => (
                <option key={w.warehouseId} value={w.warehouseId}>
                  {w.name} ({w.warehouseId})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={saving || !selectedId}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
          >
            <Save size={15} />
            {saving ? 'Saving…' : 'Save selected warehouse'}
          </button>
        </form>
      )}

      <form onSubmit={handleManualSave} className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-100 px-5 py-4">
          <label className="text-sm font-medium text-slate-700 block mb-1">Or paste warehouse ID</label>
          <p className="text-xs text-slate-400 mb-2">
            From NimbusPost dashboard → Warehouses. Example: WH-001
          </p>
          <input
            value={manualId}
            onChange={(e) => setManualId(e.target.value)}
            placeholder="WH-001"
            className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
          />
        </div>
        <button
          type="submit"
          disabled={saving || !manualId.trim()}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-white text-sm font-medium hover:bg-slate-900 disabled:opacity-50 transition-colors"
        >
          <Save size={15} />
          {saving ? 'Saving…' : 'Save warehouse ID'}
        </button>
      </form>
    </div>
  );
}
