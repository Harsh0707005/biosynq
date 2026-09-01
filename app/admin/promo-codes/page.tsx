'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, TicketPercent, FileDown, Pencil, Trash2, X, Check, Sparkles } from 'lucide-react';
import Dropdown, { type DropdownOption } from '@/components/admin/Dropdown';
import { formatPromoEligibilityLabel } from '@/lib/payment/promoEligibility';

interface PromoCodeItem {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  isActive: boolean;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  eligibleMonth1: boolean;
  eligibleMonth2: boolean;
  createdAt: string;
}

type Modal =
  | { type: 'edit'; promo: PromoCodeItem }
  | { type: 'delete'; promo: PromoCodeItem };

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

function generateOneOffCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const suffixLen = 6 + Math.floor(Math.random() * 3);
  let suffix = '';
  for (let i = 0; i < suffixLen; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `ONE-${suffix}`;
}

function isOneOffActive(promo: PromoCodeItem): boolean {
  return (
    promo.isActive &&
    promo.maxUses != null &&
    promo.usedCount < promo.maxUses &&
    (!promo.expiresAt || new Date(promo.expiresAt) > new Date())
  );
}

function PromoCycleEligibility({
  month1,
  month2,
  onChange,
}: {
  month1: boolean;
  month2: boolean;
  onChange: (next: { month1: boolean; month2: boolean }) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-slate-500 font-medium">Available for</label>
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700">
          <input
            type="checkbox"
            checked={month1}
            onChange={(e) => onChange({ month1: e.target.checked, month2 })}
            className="rounded border-slate-300"
          />
          Month 1
        </label>
        <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700">
          <input
            type="checkbox"
            checked={month2}
            onChange={(e) => onChange({ month1, month2: e.target.checked })}
            className="rounded border-slate-300"
          />
          Month 2
        </label>
      </div>
      <p className="text-[11px] text-slate-400">
        Both checked = all users. Only Month 1 or Month 2 limits who sees and can apply the code.
      </p>
    </div>
  );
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
  const [eligibleMonth1, setEligibleMonth1] = useState(true);
  const [eligibleMonth2, setEligibleMonth2] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [creatingOneOff, setCreatingOneOff] = useState(false);
  const [oneOffCode, setOneOffCode] = useState('');
  const [oneOffType, setOneOffType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [oneOffValue, setOneOffValue] = useState('');
  const [oneOffExpiresAt, setOneOffExpiresAt] = useState('');
  const [oneOffEligibleMonth1, setOneOffEligibleMonth1] = useState(true);
  const [oneOffEligibleMonth2, setOneOffEligibleMonth2] = useState(true);

  const [modal, setModal] = useState<Modal | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [editCode, setEditCode] = useState('');
  const [editType, setEditType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [editValue, setEditValue] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editEligibleMonth1, setEditEligibleMonth1] = useState(true);
  const [editEligibleMonth2, setEditEligibleMonth2] = useState(true);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const { exportPromoCodesPdf } = await import('../adminExportPdf');
      exportPromoCodesPdf(regularPromoCodes);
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

  function openEdit(promo: PromoCodeItem) {
    setEditCode(promo.code);
    setEditType(promo.type);
    setEditValue(String(promo.value));
    setEditIsActive(promo.isActive);
    setEditEligibleMonth1(promo.eligibleMonth1);
    setEditEligibleMonth2(promo.eligibleMonth2);
    setModalError(null);
    setModal({ type: 'edit', promo });
  }

  function openDelete(promo: PromoCodeItem) {
    setModalError(null);
    setModal({ type: 'delete', promo });
  }

  function closeModal() {
    setModal(null);
    setModalError(null);
    setModalLoading(false);
  }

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
          eligibleMonth1,
          eligibleMonth2,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to create promo code');

      setMessage('Promo code created successfully.');
      setCode('');
      setType('PERCENT');
      setValue('');
      setEligibleMonth1(true);
      setEligibleMonth2(true);
      await fetchPromoCodes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create promo code');
    } finally {
      setCreating(false);
    }
  }

  async function handleEditSave() {
    if (modal?.type !== 'edit') return;
    setModalLoading(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/admin/promo-codes/${modal.promo.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: editCode,
          type: editType,
          value: Number(editValue),
          isActive: editIsActive,
          eligibleMonth1: editEligibleMonth1,
          eligibleMonth2: editEligibleMonth2,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to update promo code');
      setMessage('Promo code updated successfully.');
      closeModal();
      await fetchPromoCodes();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update promo code');
    } finally {
      setModalLoading(false);
    }
  }

  async function handleDelete() {
    if (modal?.type !== 'delete') return;
    setModalLoading(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/admin/promo-codes/${modal.promo.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to delete promo code');
      setMessage('Promo code deactivated. Past orders that used it are unchanged.');
      closeModal();
      await fetchPromoCodes();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to delete promo code');
    } finally {
      setModalLoading(false);
    }
  }

  async function handleCreateOneOffPromoCode(e: React.FormEvent) {
    e.preventDefault();
    setCreatingOneOff(true);
    setError(null);
    setMessage(null);
    try {
      const numericValue = Number(oneOffValue);
      const res = await fetch('/api/admin/promo-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: oneOffCode,
          type: oneOffType,
          value: numericValue,
          maxUses: 1,
          isActive: true,
          expiresAt: oneOffExpiresAt ? new Date(oneOffExpiresAt).toISOString() : null,
          eligibleMonth1: oneOffEligibleMonth1,
          eligibleMonth2: oneOffEligibleMonth2,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to create one-off promo code');

      setMessage('One-off promo code created successfully.');
      setOneOffCode('');
      setOneOffType('PERCENT');
      setOneOffValue('');
      setOneOffExpiresAt('');
      setOneOffEligibleMonth1(true);
      setOneOffEligibleMonth2(true);
      await fetchPromoCodes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create one-off promo code');
    } finally {
      setCreatingOneOff(false);
    }
  }

  const regularPromoCodes = promoCodes.filter((p) => p.maxUses == null);
  const oneOffPromoCodes = promoCodes.filter((p) => p.maxUses != null);

  return (
    <div className="space-y-5 w-full max-w-none min-h-full">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Promo Codes</h1>
          <p className="text-slate-400 text-sm mt-0.5">{regularPromoCodes.length} promo code(s)</p>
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
            disabled={exporting || regularPromoCodes.length === 0}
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

          <PromoCycleEligibility
            month1={eligibleMonth1}
            month2={eligibleMonth2}
            onChange={({ month1, month2 }) => {
              setEligibleMonth1(month1);
              setEligibleMonth2(month2);
            }}
          />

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
          ) : regularPromoCodes.length === 0 ? (
            <p className="text-sm text-slate-400 py-10 text-center">No promo codes created yet.</p>
          ) : (
            <div className="space-y-2">
              {regularPromoCodes.map((promo) => (
                <div key={promo.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{promo.code}</p>
                      <span
                        className={`flex-shrink-0 text-[10px] font-bold px-2 py-1 rounded-full ${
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
                      {' · '}
                      {formatPromoEligibilityLabel(promo.eligibleMonth1, promo.eligibleMonth2)}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">Created: {formatDate(promo.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => openEdit(promo)}
                      title="Edit promo code"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => openDelete(promo)}
                      title="Deactivate promo code"
                      disabled={!promo.isActive}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-slate-400 disabled:hover:bg-transparent"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">One-off Promo Codes</h2>
            <p className="text-xs text-slate-500 mt-1">
              Single-use codes for one-time discounts
            </p>
          </div>
          <Sparkles size={18} className="text-teal-500" />
        </div>

        <form onSubmit={handleCreateOneOffPromoCode} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1 lg:col-span-1">
            <label className="text-xs text-slate-500 font-medium">Code</label>
            <div className="flex gap-2">
              <input
                value={oneOffCode}
                onChange={(e) => setOneOffCode(e.target.value.toUpperCase())}
                required
                className="flex-1 min-w-0 px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                placeholder="ONE-K7F2Q9"
              />
              <button
                type="button"
                onClick={() => setOneOffCode(generateOneOffCode())}
                className="flex-shrink-0 px-3 py-2.5 text-sm font-medium border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 rounded-xl transition-colors"
                title="Generate random code"
              >
                <Sparkles size={14} />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500 font-medium">Type</label>
            <Dropdown
              value={oneOffType}
              onChange={(next) => setOneOffType(next as 'PERCENT' | 'FIXED')}
              options={PROMO_TYPE_OPTIONS}
              placeholder="Select promo type"
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500 font-medium">
              Value {oneOffType === 'PERCENT' ? '(%)' : '(INR)'}
            </label>
            <input
              type="number"
              min="1"
              max={oneOffType === 'PERCENT' ? 100 : undefined}
              step="0.01"
              value={oneOffValue}
              onChange={(e) => setOneOffValue(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
              placeholder={oneOffType === 'PERCENT' ? '10' : '500'}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-500 font-medium">Expiry (optional)</label>
            <input
              type="datetime-local"
              value={oneOffExpiresAt}
              onChange={(e) => setOneOffExpiresAt(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
            />
          </div>

          <PromoCycleEligibility
            month1={oneOffEligibleMonth1}
            month2={oneOffEligibleMonth2}
            onChange={({ month1, month2 }) => {
              setOneOffEligibleMonth1(month1);
              setOneOffEligibleMonth2(month2);
            }}
          />

          <div className="md:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={creatingOneOff}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {creatingOneOff ? 'Creating...' : 'Create one-off code'}
            </button>
          </div>
        </form>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : oneOffPromoCodes.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">No one-off codes created yet.</p>
        ) : (
          <div className="space-y-2">
            {oneOffPromoCodes.map((promo) => {
              const active = isOneOffActive(promo);
              return (
                <div
                  key={promo.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-100"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-slate-900 truncate">{promo.code}</p>
                      <span
                        className={`flex-shrink-0 text-[10px] font-bold px-2 py-1 rounded-full ${
                          active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {active ? 'ACTIVE' : 'EXPIRED'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {promo.type === 'PERCENT'
                        ? `${promo.value}% off`
                        : `INR ${promo.value.toLocaleString('en-IN')} off`}
                      {' · '}
                      {formatPromoEligibilityLabel(promo.eligibleMonth1, promo.eligibleMonth2)}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">Created: {formatDate(promo.createdAt)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-sm p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {modal.type === 'edit' && (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Edit Promo Code</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{modal.promo.code}</p>
                  </div>
                  <button
                    onClick={closeModal}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50"
                  >
                    <X size={14} />
                  </button>
                </div>
                {modalError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {modalError}
                  </p>
                )}
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-500 font-medium">Code</label>
                    <input
                      value={editCode}
                      onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                      placeholder="WELCOME10"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-500 font-medium">Type</label>
                    <Dropdown
                      value={editType}
                      onChange={(next) => setEditType(next as 'PERCENT' | 'FIXED')}
                      options={PROMO_TYPE_OPTIONS}
                      placeholder="Select promo type"
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-500 font-medium">
                      Value {editType === 'PERCENT' ? '(%)' : '(INR)'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={editType === 'PERCENT' ? 100 : undefined}
                      step="0.01"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10"
                      placeholder={editType === 'PERCENT' ? '10' : '500'}
                    />
                  </div>
                  <PromoCycleEligibility
                    month1={editEligibleMonth1}
                    month2={editEligibleMonth2}
                    onChange={({ month1, month2 }) => {
                      setEditEligibleMonth1(month1);
                      setEditEligibleMonth2(month2);
                    }}
                  />
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <div
                      onClick={() => setEditIsActive(!editIsActive)}
                      className={`relative rounded-full transition-colors ${editIsActive ? 'bg-teal-500' : 'bg-slate-200'}`}
                      style={{ width: '2rem', height: '1.125rem' }}
                    >
                      <div
                        className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                          editIsActive ? 'translate-x-3.5' : 'translate-x-0.5'
                        }`}
                      />
                    </div>
                    <span className="text-xs text-slate-600 font-medium">
                      {editIsActive ? 'Active' : 'Inactive'}
                    </span>
                  </label>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={closeModal}
                    className="flex-1 px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleEditSave}
                    disabled={modalLoading}
                    className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50"
                  >
                    <Check size={13} />
                    {modalLoading ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </>
            )}

            {modal.type === 'delete' && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Deactivate Promo Code</h3>
                  <button
                    onClick={closeModal}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50"
                  >
                    <X size={14} />
                  </button>
                </div>
                <p className="text-sm text-slate-600">
                  Deactivate <span className="font-semibold text-slate-900">{modal.promo.code}</span>?
                  It will stop working for new checkouts. Past orders that used it stay unchanged.
                </p>
                {modalError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {modalError}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    onClick={closeModal}
                    className="flex-1 px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={modalLoading}
                    className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-red-500 hover:bg-red-600 text-white rounded-xl transition-colors disabled:opacity-50"
                  >
                    <Trash2 size={13} />
                    {modalLoading ? 'Deactivating...' : 'Deactivate'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
