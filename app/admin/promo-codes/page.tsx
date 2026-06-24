'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, TicketPercent, FileDown } from 'lucide-react';
import Dropdown, { type DropdownOption } from '@/components/admin/Dropdown';

interface PromoCodeItem {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  isActive: boolean;
  createdAt: string;
}

const PROMO_TYPE_OPTIONS: DropdownOption[] = [
  { value: 'PERCENT', label: 'Percent based' },
  { value: 'FIXED', label: 'Fixed amount' },
];

function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminPromoCodesPage() {
  const [promoCodes, setPromoCodes] = useState<PromoCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [type, setType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [value, setValue] = useState('');
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const { exportPromoCodesPdf } = await import('../adminExportPdf');
      exportPromoCodesPdf(promoCodes);
    } finally {
      setExporting(false);
    }
  }

  const fetchPromoCodes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/promo-codes');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load promo codes');
      setPromoCodes((data.promoCodes || []) as PromoCodeItem[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load promo codes');
      setPromoCodes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPromoCodes();
  }, [fetchPromoCodes]);

  async function handleCreatePromoCode(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setMessage(null);
    try {
      const numericValue = Number(value);
      const res = await fetch('/api/admin/promo-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          type,
          value: numericValue,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to create promo code');

      setMessage('Promo code created successfully.');
      setCode('');
      setType('PERCENT');
      setValue('');
      await fetchPromoCodes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create promo code');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-5 w-full max-w-none min-h-full">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Promo Codes</h1>
          <p className="text-slate-400 text-sm mt-0.5">{promoCodes.length} promo code(s)</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchPromoCodes}
            className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
            title="Refresh promo codes"
          >
            <RefreshCw size={14} />
          </button>
          <button
            onClick={handleExport}
            disabled={exporting || promoCodes.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
            {exporting ? 'Generating…' : 'Export PDF'}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">
          {error}
        </div>
      )}
      {message && (
        <div className="bg-teal-50 border border-teal-100 text-teal-700 rounded-xl px-4 py-3 text-sm">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <form
          onSubmit={handleCreatePromoCode}
          className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3 lg:col-span-2"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Create Promo Code</h2>
              <p className="text-xs text-slate-500 mt-1">
                Choose percent based or fixed amount discount
              </p>
            </div>
            <TicketPercent size={18} className="text-teal-500" />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500 font-medium">Code</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              required
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
              placeholder="WELCOME10"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500 font-medium">Type</label>
            <Dropdown
              value={type}
              onChange={(next) => setType(next as 'PERCENT' | 'FIXED')}
              options={PROMO_TYPE_OPTIONS}
              placeholder="Select promo type"
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500 font-medium">
              Value {type === 'PERCENT' ? '(%)' : '(INR)'}
            </label>
            <input
              type="number"
              min="1"
              max={type === 'PERCENT' ? 100 : undefined}
              step="0.01"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
              placeholder={type === 'PERCENT' ? '10' : '500'}
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {creating ? 'Creating...' : 'Create Promo Code'}
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 lg:col-span-3">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : promoCodes.length === 0 ? (
            <p className="text-sm text-slate-400 py-10 text-center">No promo codes created yet.</p>
          ) : (
            <div className="space-y-2">
              {promoCodes.map((promo) => (
                <div key={promo.id} className="p-3 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900">{promo.code}</p>
                    <span
                      className={`text-[10px] font-bold px-2 py-1 rounded-full ${
                        promo.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {promo.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {promo.type === 'PERCENT'
                      ? `${promo.value}% off`
                      : `INR ${promo.value.toLocaleString('en-IN')} off`}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">Created: {formatDate(promo.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
