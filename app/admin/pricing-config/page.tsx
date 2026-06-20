'use client';

import { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal, RotateCcw, Save, AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface PricingConfig {
  SHIPPING_COST: number;
  PACKAGING_COST: number;
  GATEWAY_RATE: number;
  GST_RATE: number;
  CM_FLOOR: number;
  TARGET_CM: number;
  PREMIUM_MULTIPLIER: number;
  MAX_PRICE_RATIO: number;
  RESET_DEPOSIT: number;
  RESET_DISCOUNT: number;
}

interface Field {
  key: keyof PricingConfig;
  label: string;
  description: string;
  format: 'rupees' | 'percent' | 'decimal';
}

const FIELDS: Field[] = [
  { key: 'SHIPPING_COST',      label: 'Shipping Cost',       description: 'Rupees per order',           format: 'rupees'  },
  { key: 'PACKAGING_COST',     label: 'Packaging Cost',      description: 'Rupees per order',           format: 'rupees'  },
  { key: 'GATEWAY_RATE',       label: 'Gateway Rate',        description: 'Payment gateway fee (%)',     format: 'percent' },
  { key: 'GST_RATE',           label: 'GST Rate',            description: 'Tax rate (%)',               format: 'percent' },
  { key: 'CM_FLOOR',           label: 'CM Floor',            description: 'Minimum contribution margin (%)', format: 'percent' },
  { key: 'TARGET_CM',          label: 'Target CM',           description: 'Target contribution margin (%)',  format: 'percent' },
  { key: 'PREMIUM_MULTIPLIER', label: 'Premium Multiplier',  description: 'Multiplier for premium plans',    format: 'decimal' },
  { key: 'MAX_PRICE_RATIO',    label: 'Max Price Ratio',     description: 'Max allowed price vs MRP',        format: 'decimal' },
  { key: 'RESET_DEPOSIT',      label: 'Reset Deposit',       description: 'Reset deposit amount (₹)',        format: 'rupees'  },
  { key: 'RESET_DISCOUNT',     label: 'Reset Discount',      description: 'Discount on reset (%)',           format: 'percent' },
];

function toDisplay(key: keyof PricingConfig, value: number, format: Field['format']): string {
  if (format === 'percent') return String(+(value * 100).toFixed(4));
  return String(value);
}

function fromDisplay(value: string, format: Field['format']): number {
  const n = parseFloat(value);
  if (!isFinite(n)) return NaN;
  if (format === 'percent') return n / 100;
  return n;
}

function formatValue(value: number, format: Field['format']): string {
  if (format === 'rupees') return `₹${value}`;
  if (format === 'percent') return `${+(value * 100).toFixed(2)}%`;
  return String(value);
}

export default function AdminPricingConfigPage() {
  const [override, setOverride] = useState<PricingConfig | null>(null);
  const [fallback, setFallback] = useState<PricingConfig | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/pricing-config');
      const data = await res.json() as { override: PricingConfig | null; fallback: PricingConfig; updatedAt: string | null };
      if (!res.ok) throw new Error('Failed to load');
      setFallback(data.fallback);
      setOverride(data.override);
      setUpdatedAt(data.updatedAt);

      // Populate inputs from override if exists, else fallback
      const source = data.override ?? data.fallback;
      const init: Record<string, string> = {};
      for (const f of FIELDS) {
        init[f.key] = toDisplay(f.key, source[f.key], f.format);
      }
      setInputs(init);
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
      const payload: Record<string, number> = {};
      for (const f of FIELDS) {
        const v = fromDisplay(inputs[f.key] ?? '', f.format);
        if (!isFinite(v) || v <= 0) throw new Error(`Invalid value for ${f.label}`);
        payload[f.key] = v;
      }
      const res = await fetch('/api/admin/pricing-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Save failed');
      setOverride(data.override as PricingConfig);
      setUpdatedAt(data.updatedAt);
      setSuccess('Pricing config saved. IPDs will now use these values.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    if (!confirm('Remove the manual override? IPDs will revert to the AI rulebook.')) return;
    setClearing(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/pricing-config', { method: 'DELETE' });
      if (!res.ok) throw new Error('Clear failed');
      setOverride(null);
      setUpdatedAt(null);
      // Reset inputs to fallback
      if (fallback) {
        const init: Record<string, string> = {};
        for (const f of FIELDS) init[f.key] = toDisplay(f.key, fallback[f.key], f.format);
        setInputs(init);
      }
      setSuccess('Override cleared. AI rulebook will be used for future IPDs.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Clear failed');
    } finally {
      setClearing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-center gap-3 mb-6">
        <SlidersHorizontal size={20} className="text-teal-600" />
        <div>
          <h1 className="text-xl font-semibold text-slate-800">Pricing Configuration</h1>
          <p className="text-sm text-slate-500">Override the AI rulebook values for IPD pricing.</p>
        </div>
      </div>

      {/* Status banner */}
      <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 mb-6 text-sm ${
        override
          ? 'bg-teal-50 border-teal-200 text-teal-800'
          : 'bg-amber-50 border-amber-200 text-amber-800'
      }`}>
        <Info size={16} className="mt-0.5 shrink-0" />
        <div>
          {override ? (
            <>
              <span className="font-semibold">Manual override active.</span> IPDs are using these values.
              {updatedAt && (
                <span className="text-teal-600 ml-1">
                  Last saved {new Date(updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.
                </span>
              )}
            </>
          ) : (
            <>
              <span className="font-semibold">No override set.</span> IPDs use the AI-extracted rulebook (or built-in fallback if no file is uploaded).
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

      <form onSubmit={handleSave}>
        <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            {FIELDS.map((f, i) => {
              const fb = fallback?.[f.key];
              return (
                <div
                  key={f.key}
                  className={`px-5 py-4 ${i % 2 === 0 && i < FIELDS.length - 1 ? 'sm:border-b border-slate-100' : ''} ${i < FIELDS.length - 2 ? 'border-b border-slate-100 sm:border-b-0' : ''}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor={f.key} className="text-sm font-medium text-slate-700">
                      {f.label}
                    </label>
                    {fb !== undefined && (
                      <span className="text-xs text-slate-400">
                        fallback: {formatValue(fb, f.format)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mb-2">{f.description}</p>
                  <div className="flex items-center gap-2">
                    {f.format === 'rupees' && (
                      <span className="text-sm text-slate-400">₹</span>
                    )}
                    <input
                      id={f.key}
                      type="number"
                      step="any"
                      min="0"
                      value={inputs[f.key] ?? ''}
                      onChange={(e) => setInputs((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent"
                    />
                    {f.format === 'percent' && (
                      <span className="text-sm text-slate-400">%</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
          >
            <Save size={15} />
            {saving ? 'Saving…' : 'Save & Activate Override'}
          </button>
          {override && (
            <button
              type="button"
              onClick={handleClear}
              disabled={clearing}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-red-50 hover:text-red-600 hover:border-red-200 disabled:opacity-50 transition-colors"
            >
              <RotateCcw size={14} />
              {clearing ? 'Clearing…' : 'Clear Override'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
