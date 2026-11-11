'use client';

import { useState, useEffect, useCallback, useRef, Suspense, type Dispatch, type SetStateAction } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    Package, Search, ChevronDown, ChevronUp, RefreshCw,
    CheckCircle2, Truck, MapPin, ClipboardCheck, Activity,
    AlertCircle, Clock, Box, BadgeCheck, Loader2, Download, FileDown, PackageCheck, X,
    Trash2,
} from 'lucide-react';
import { markAdminItemOpened } from '@/lib/admin/markOpenedClient';

// ── Types ────────────────────────────────────────────────────────────────────

interface StackItem {
    skuCode: string;
    name: string;
    category?: string;
    dosagePerDay?: string;
    durationWeeks?: number;
    reason?: string;
    subText?: string | null;
}

type StickerAssetStatus = 'idle' | 'pending' | 'processing' | 'ready' | 'failed';

interface StickerAssetState {
    status: StickerAssetStatus;
    s3Key?: string | null;
    error?: string | null;
    generatedAt?: string | null;
    kitDays?: number | null;
}

interface OpsOrder {
    id: string;
    uvOrderId: string | null;
    orderId: string | null;
    status: string;
    amount: number;
    currency: string;
    trackingNumber: string | null;
    labelPrinted: boolean;
    labelPrintedAt: string | null;
    dispatchedAt: string | null;
    deliveryDate: string | null;
    opsNotes: string | null;
    qcChecks: { skuCount: boolean; stickerAccuracy: boolean; sealIntegrity: boolean } | null;
    day1ConfirmedAt: string | null;
    day1ConfirmedBy: string | null;
    isOpened?: boolean;
    createdAt: string;
    updatedAt: string;
    user: { id: string; name: string; phoneNumber: string; uvPatientId?: string | null };
    uvPatientId?: string | null;
    shippingName?: string | null;
    shippingPhone?: string | null;
    shippingAddress?: string | null;
    shippingCity?: string | null;
    shippingState?: string | null;
    shippingPincode?: string | null;
    rapidshypShipment?: {
        shipmentId: string;
        awbGenerated: boolean;
        awb: string | null;
        courierName: string | null;
        parentCourierName: string | null;
        labelURL: string | null;
        manifestURL: string | null;
        trackingURL?: string | null;
        paymentMethod: string | null;
        collectableAmount: number | null;
        previousShipmentId?: string | null;
        rebookedFrom?: {
            shipmentId: string | null;
            awb: string | null;
            courierName: string | null;
        } | null;
    } | null;
    rapidshypBookingError?: string | null;
    nimbuspostShipment?: {
        orderId: string | null;
        awb: string | null;
        courierName: string | null;
        courierCode?: string | null;
        labelURL: string | null;
        trackingURL?: string | null;
        trackingShortURL?: string | null;
        previousAwb?: string | null;
        rebookedFrom?: {
            orderId: string | null;
            awb: string | null;
            courierName: string | null;
        } | null;
    } | null;
    nimbuspostBookingError?: string | null;
    shiprocketShipment?: {
        orderId: string | null;
        shipmentId: string | null;
        awb: string | null;
        courierName: string | null;
        courierId?: string | null;
        labelURL: string | null;
        trackingURL?: string | null;
        pickupScheduledDate?: string | null;
        previousAwb?: string | null;
        rebookedFrom?: {
            orderId: string | null;
            awb: string | null;
            courierName: string | null;
        } | null;
    } | null;
    shiprocketBookingError?: string | null;
    city?: string | null;
    thyrocareAddress?: {
        mainAddress: string | null;
        city: string | null;
        state: string | null;
        pincode: string | null;
        fullAddress: string | null;
    } | null;
    hasPaidStack?: boolean;
    stickerAssets?: { combined?: StickerAssetState };
    ipdStack: {
        mandatory: StackItem[];
        optional: StackItem[];
        kitDays?: number;
        fromPaidSnapshot?: boolean;
        optionalUnconfirmed?: boolean;
    } | null;
}

// ── Toast (matches other admin pages) ─────────────────────────────────────────

type Toast = { id: number; msg: string; type: 'success' | 'error' };

function Toaster({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
    return (
        <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 pointer-events-none">
            {toasts.map((t) => (
                <div
                    key={t.id}
                    className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto ${
                        t.type === 'success' ? 'bg-teal-600 text-white' : 'bg-red-600 text-white'
                    }`}
                >
                    {t.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{t.msg}</span>
                    <button type="button" onClick={() => remove(t.id)} className="ml-1 opacity-70 hover:opacity-100">
                        <X size={13} />
                    </button>
                </div>
            ))}
        </div>
    );
}

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
    pending:          { label: 'Pending Payment', color: 'text-slate-500',   bg: 'bg-slate-100',   icon: Clock },
    failed:           { label: 'Failed',           color: 'text-red-600',    bg: 'bg-red-50',      icon: AlertCircle },
    completed:        { label: 'Paid (legacy)',     color: 'text-blue-600',   bg: 'bg-blue-50',     icon: CheckCircle2 },
    NEW:              { label: 'New',               color: 'text-blue-700',   bg: 'bg-blue-50',     icon: BadgeCheck },
    IN_PROCESSING:    { label: 'Processing',        color: 'text-indigo-700', bg: 'bg-indigo-50',   icon: Loader2 },
    READY_FOR_PICKUP: { label: 'Ready for Pickup',  color: 'text-cyan-700',   bg: 'bg-cyan-50',     icon: MapPin },
    SHIPPED:          { label: 'Shipped',           color: 'text-sky-700',    bg: 'bg-sky-50',      icon: Truck },
    DELIVERED:        { label: 'Delivered',         color: 'text-green-700',  bg: 'bg-green-50',    icon: CheckCircle2 },
    // Legacy / removed — still display if an old order has them
    PRINTED:          { label: 'Printed (legacy)',  color: 'text-purple-700', bg: 'bg-purple-50',   icon: ClipboardCheck },
    PACKING:          { label: 'Packing (legacy)',  color: 'text-orange-700', bg: 'bg-orange-50',   icon: Box },
    QC_PASSED:        { label: 'QC Passed (legacy)', color: 'text-lime-700',  bg: 'bg-lime-50',     icon: CheckCircle2 },
    INVOICED:         { label: 'Invoiced (legacy)', color: 'text-teal-700',   bg: 'bg-teal-50',     icon: ClipboardCheck },
    ACTIVE:           { label: 'Active (legacy)',   color: 'text-emerald-700',bg: 'bg-emerald-50',  icon: Activity },
};

const STATUS_GROUPS = [
    { label: 'All',              statuses: [] as string[] },
    { label: 'New',              statuses: ['NEW'] },
    { label: 'Processing',       statuses: ['IN_PROCESSING'] },
    { label: 'Ready for Pickup', statuses: ['READY_FOR_PICKUP'] },
    { label: 'Shipped',          statuses: ['SHIPPED'] },
    { label: 'Delivered',         statuses: ['DELIVERED'] },
];

const ALL_OPS_STATUSES = [
    'NEW', 'IN_PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED',
];

function fmt(n: number) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

function fmtCharge(n: number) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(n);
}

function fmtDate(s: string | null) {
    if (!s) return '—';
    return new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

type ShippingChargeState = {
    status: 'loading' | 'available' | 'unavailable';
    chargeInr: number | null;
    courierName: string | null;
    courierCount: number;
    reason: string | null;
};

type CourierOption = {
    id: string;
    courierName: string | null;
    parentCourierName?: string | null;
    courierCode?: string | null;
    chargeInr: number;
    edd?: string | null;
    tatDays?: number | null;
    freightMode?: string | null;
};

function CourierSelector({
    quotes,
    cheapestId,
    selectedId,
    onChange,
    loading,
    unavailableReason,
}: {
    quotes: CourierOption[];
    cheapestId: string | null;
    selectedId: string;
    onChange: (id: string) => void;
    loading: boolean;
    unavailableReason: string | null;
}) {
    return (
        <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Courier <span className="font-normal normal-case tracking-normal text-slate-400">(optional — defaults to cheapest)</span>
            </p>
            {loading ? (
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Loader2 size={11} className="animate-spin" />
                    Loading courier rates…
                </p>
            ) : quotes.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                    No courier rates available
                    {unavailableReason ? ` — ${unavailableReason}` : ''}. Booking will use the provider&apos;s default allocation.
                </p>
            ) : (
                <select
                    value={selectedId}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:border-teal-400 bg-white"
                >
                    {quotes.map((q) => {
                        const isCheapest = cheapestId != null && q.id === cheapestId;
                        const label = [
                            q.courierName || q.courierCode || q.id,
                            q.freightMode ? `(${q.freightMode})` : null,
                            q.edd ? `EDD ${q.edd}` : q.tatDays != null ? `${q.tatDays}d` : null,
                            `· ${fmtCharge(q.chargeInr)}`,
                            isCheapest ? '· cheapest' : null,
                        ]
                            .filter(Boolean)
                            .join(' ');
                        return (
                            <option key={q.id} value={q.id}>
                                {label}
                            </option>
                        );
                    })}
                </select>
            )}
        </div>
    );
}

function ShippingChargeLine({ charge }: { charge: ShippingChargeState }) {
    if (charge.status === 'loading') {
        return (
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Loader2 size={11} className="animate-spin" />
                Fetching shipping charge…
            </p>
        );
    }
    if (charge.status === 'unavailable') {
        return (
            <p className="text-[11px] text-slate-400" title={charge.reason ?? undefined}>
                Shipping charge: <span className="italic">unavailable</span>
                {charge.reason ? <span className="text-slate-300"> — {charge.reason}</span> : null}
            </p>
        );
    }
    return (
        <p className="text-[11px] text-slate-600">
            Shipping charge:{' '}
            <span className="font-semibold text-slate-800">{fmtCharge(charge.chargeInr ?? 0)}</span>
            {charge.courierName ? (
                <span className="text-slate-400">
                    {' '}
                    · cheapest via {charge.courierName}
                    {charge.courierCount > 1 ? ` (${charge.courierCount} options)` : ''}
                </span>
            ) : null}
        </p>
    );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
    const cfg = STATUS_CONFIG[status] ?? { label: status, color: 'text-slate-600', bg: 'bg-slate-100', icon: Clock };
    const Icon = cfg.icon;
    return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.color} ${cfg.bg}`}>
            <Icon size={11} />
            {cfg.label}
        </span>
    );
}

function StackSection({ stack }: {
    stack: {
        mandatory: StackItem[];
        optional: StackItem[];
        fromPaidSnapshot?: boolean;
        optionalUnconfirmed?: boolean;
    };
}) {
    // Add-ons are only known to be *paid for* when they come from the checkout snapshot.
    // Without one we still list the IPD's optional items, but flag them so ops verifies
    // against the payment before packing.
    const unconfirmed = stack.optionalUnconfirmed === true;
    return (
        <div className="space-y-3">
            {stack.mandatory.length > 0 ? (
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Core ({stack.mandatory.length})
                    </p>
                    <div className="space-y-1">
                        {stack.mandatory.map((item, i) => (
                            <div key={i} className="flex gap-2 items-start text-xs rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2">
                                <span className="w-4 h-4 rounded bg-emerald-700 text-white flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5">✓</span>
                                <div className="min-w-0">
                                    <span className="font-semibold text-slate-800">{item.name}</span>
                                    {item.dosagePerDay && <span className="text-emerald-700 font-medium ml-2">{item.dosagePerDay}</span>}
                                    {item.durationWeeks && <span className="text-slate-400 ml-1">{item.durationWeeks}w</span>}
                                    {item.subText && <p className="text-slate-500 mt-0.5">{item.subText}</p>}
                                    {item.reason && <p className="text-slate-500 mt-0.5 italic">{item.reason}</p>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Core (0)
                    </p>
                    <p className="text-xs text-slate-400 italic">
                        {stack.fromPaidSnapshot
                            ? 'No core supplements in this paid stack.'
                            : 'No core supplements in this IPD.'}
                    </p>
                </div>
            )}
            {stack.optional.length > 0 ? (
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Optional add-ons ({stack.optional.length})
                        {unconfirmed && (
                            <span className="ml-1.5 normal-case tracking-normal font-medium text-amber-600">
                                · from IPD, selection not recorded — verify before packing
                            </span>
                        )}
                    </p>
                    <div className="space-y-1">
                        {stack.optional.map((item, i) => (
                            <div
                                key={i}
                                className={`flex gap-2 items-start text-xs rounded-lg px-3 py-2 border ${
                                    unconfirmed ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'
                                }`}
                            >
                                <span className="w-4 h-4 rounded border border-slate-300 bg-white flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5 text-slate-400">+</span>
                                <div className="min-w-0">
                                    <span className="font-semibold text-slate-800">{item.name}</span>
                                    {item.dosagePerDay && <span className="text-emerald-700 font-medium ml-2">{item.dosagePerDay}</span>}
                                    {item.durationWeeks && <span className="text-slate-400 ml-1">{item.durationWeeks}w</span>}
                                    {item.subText && <p className="text-slate-500 mt-0.5">{item.subText}</p>}
                                    {item.reason && <p className="text-slate-500 mt-0.5 italic">{item.reason}</p>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Optional add-ons (0)
                    </p>
                    <p className="text-xs text-slate-400 italic">
                        {stack.fromPaidSnapshot
                            ? 'User selected no add-ons at checkout — core stack only.'
                            : 'No optional add-ons in this IPD.'}
                    </p>
                </div>
            )}
        </div>
    );
}

interface StackPoolResponse {
    mandatory: StackItem[];
    allOptional: StackItem[];
    selectedOptionalSkuCodes: string[];
    selectedMandatorySkuCodes: string[];
}

interface StackSaveResponse {
    ipdStack: NonNullable<OpsOrder['ipdStack']>;
    stickerAssets: OpsOrder['stickerAssets'];
    opsNotes: string | null;
}

function StackEditor({
    orderId,
    onCancel,
    onSaved,
    onToast,
}: {
    orderId: string;
    onCancel: () => void;
    onSaved: (data: StackSaveResponse) => void;
    onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
    const [pool, setPool] = useState<StackPoolResponse | null>(null);
    const [selectedOptional, setSelectedOptional] = useState<Set<string>>(new Set());
    const [selectedMandatory, setSelectedMandatory] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError('');
        fetch(`/api/admin/ops/orders/${orderId}/stack`)
            .then(async (res) => {
                const data = await res.json();
                if (!res.ok) throw new Error(data.error ?? 'Could not load supplement stack');
                if (cancelled) return;
                setPool(data);
                setSelectedOptional(new Set(data.selectedOptionalSkuCodes ?? []));
                setSelectedMandatory(new Set(data.selectedMandatorySkuCodes ?? []));
            })
            .catch((e) => {
                if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load supplement stack');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [orderId]);

    const toggleIn = (setter: Dispatch<SetStateAction<Set<string>>>) => (skuCode: string) => {
        setter((prev) => {
            const next = new Set(prev);
            if (next.has(skuCode)) next.delete(skuCode);
            else next.add(skuCode);
            return next;
        });
    };

    const save = async () => {
        setSaving(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${orderId}/stack`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    selectedOptionalSkuCodes: [...selectedOptional],
                    selectedMandatorySkuCodes: [...selectedMandatory],
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? 'Save failed');
            onSaved(data);
        } catch (e) {
            const msg = e instanceof Error ? e.message : 'Save failed';
            setError(msg);
            onToast(msg, 'error');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <p className="text-xs text-slate-400 italic">Loading supplement catalog…</p>;
    }
    if (error && !pool) {
        return <p className="text-xs text-red-600">{error}</p>;
    }
    if (!pool) return null;

    const renderToggleRow = (item: StackItem, checked: boolean, onToggle: () => void) => (
        <label
            key={item.skuCode}
            className={`flex gap-2 items-start text-xs rounded-lg px-3 py-2 border cursor-pointer ${
                checked ? 'bg-white border-teal-300' : 'bg-slate-50 border-slate-200'
            }`}
        >
            <input
                type="checkbox"
                checked={checked}
                onChange={onToggle}
                className="mt-0.5"
            />
            <div className="min-w-0">
                <span className="font-semibold text-slate-800">{item.name}</span>
                {item.dosagePerDay && <span className="text-emerald-700 font-medium ml-2">{item.dosagePerDay}</span>}
                {item.durationWeeks && <span className="text-slate-400 ml-1">{item.durationWeeks}w</span>}
                {item.subText && <p className="text-slate-500 mt-0.5">{item.subText}</p>}
            </div>
        </label>
    );

    return (
        <div className="space-y-3 rounded-lg border border-teal-200 bg-teal-50/40 p-3">
            <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Core — uncheck to remove ({selectedMandatory.size}/{pool.mandatory.length})
                </p>
                {pool.mandatory.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">No core supplements in this IPD.</p>
                ) : (
                    <div className="space-y-1">
                        {pool.mandatory.map((item) =>
                            renderToggleRow(
                                item,
                                selectedMandatory.has(item.skuCode),
                                () => toggleIn(setSelectedMandatory)(item.skuCode),
                            ),
                        )}
                    </div>
                )}
            </div>
            <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Optional add-ons — check to include ({selectedOptional.size}/{pool.allOptional.length})
                </p>
                {pool.allOptional.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">No optional add-ons in this IPD.</p>
                ) : (
                    <div className="space-y-1">
                        {pool.allOptional.map((item) =>
                            renderToggleRow(
                                item,
                                selectedOptional.has(item.skuCode),
                                () => toggleIn(setSelectedOptional)(item.skuCode),
                            ),
                        )}
                    </div>
                )}
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex gap-2 pt-1">
                <button
                    type="button"
                    disabled={saving}
                    onClick={save}
                    className="px-3 py-1.5 rounded-md bg-teal-700 text-white text-[11px] font-semibold hover:bg-teal-800 disabled:opacity-50"
                >
                    {saving ? 'Saving…' : 'Save changes'}
                </button>
                <button
                    type="button"
                    disabled={saving}
                    onClick={onCancel}
                    className="px-3 py-1.5 rounded-md border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                    Cancel
                </button>
            </div>
            <p className="text-[10px] text-slate-400">
                Saving recalculates the paid stack (core and add-ons) and resets cached sachet stickers — regenerate them afterwards. Pick sheet, packing sheet, and other warehouse PDFs pick up the change automatically.
            </p>
        </div>
    );
}

function stickerStatusLabel(s: StickerAssetStatus | undefined): string {
    switch (s) {
        case 'processing': return 'Generating…';
        case 'ready': return 'Ready';
        case 'failed': return 'Failed';
        case 'pending': return 'Queued';
        default: return 'Not generated';
    }
}

type DocType =
    | 'pick-sheet'
    | 'supplement-summary'
    | 'box-insert'
    | 'outer-box-sticker'
    | 'delivery-sticker'
    | 'packing-sheet-excel'
    | 'picking-sheet-excel';

const DOC_META: Record<DocType, { label: string; description: string; ext: 'pdf' | 'xlsx'; prefix: string }> = {
    'pick-sheet':           { label: 'Pick sheet',           description: 'Ingredient-level pick list for warehouse.',                  ext: 'pdf',  prefix: 'UVERAA_Pick_Sheet' },
    'supplement-summary':   { label: 'Supplement summary',   description: 'Full per-SKU schedule with timing and duration.',            ext: 'pdf',  prefix: 'UVERAA_Supplement_Summary' },
    'box-insert':           { label: 'Box insert',           description: 'A4 supplement kit reference card for inside the kit box.',   ext: 'pdf',  prefix: 'UVERAA_Box_Insert' },
    'outer-box-sticker':    { label: 'Outer box sticker',    description: '75×100 mm label for the shipping box.',                      ext: 'pdf',  prefix: 'UVERAA_OuterBox_Sticker' },
    'delivery-sticker':     { label: 'Delivery sticker',     description: '75×100 mm shipping label with customer & delivery details.', ext: 'pdf',  prefix: 'UVERAA_Delivery_Sticker' },
    'packing-sheet-excel':  { label: 'Packing sheet',        description: 'Excel packing checklist for warehouse.',                     ext: 'xlsx', prefix: 'UVERAA_Packing_Sheet' },
    'picking-sheet-excel':  { label: 'Picking sheet',        description: 'Excel picking sheet grouped by SKU.',                        ext: 'xlsx', prefix: 'UVERAA_Picking_Sheet' },
};

// Delivery sticker temporarily hidden per Harsh's request (Aug 2026).
const SHOW_DELIVERY_STICKER = false;

function DocRow({
    orderId,
    type,
    suffix,
}: {
    orderId: string;
    type: DocType;
    suffix: string;
}) {
    const [busy, setBusy] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const [error, setError] = useState('');
    const meta = DOC_META[type];

    const handleDownload = async () => {
        setBusy(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${orderId}/${type}`);
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error((data as { error?: string }).error ?? 'Download failed');
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${meta.prefix}_${suffix}.${meta.ext}`;
            a.click();
            URL.revokeObjectURL(url);
            setDownloaded(true);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Download failed');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">{meta.label}</span>
                {downloaded && (
                    <span className="text-[10px] font-medium text-emerald-700">Downloaded</span>
                )}
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">{meta.description}</p>
            <button
                type="button"
                disabled={busy}
                onClick={handleDownload}
                className="flex items-center justify-center gap-1.5 w-full px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 disabled:opacity-50 transition"
            >
                {busy ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                {busy ? 'Downloading…' : downloaded ? 'Download again' : `Download ${meta.ext.toUpperCase()}`}
            </button>
            {error && <p className="text-[10px] text-red-600">{error}</p>}
        </div>
    );
}

function DownloadAllButton({ orderId, suffix }: { orderId: string; suffix: string }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const handleDownload = async () => {
        setBusy(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${orderId}/download-all`);
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error((data as { error?: string }).error ?? 'Download failed');
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `UVERAA_Order_Docs_${suffix}.zip`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Download failed');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-1">
            <button
                type="button"
                disabled={busy}
                onClick={handleDownload}
                className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 transition"
            >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
                {busy ? 'Zipping…' : 'Download all (.zip)'}
            </button>
            <p className="text-[10px] text-slate-400 leading-relaxed">
                Warehouse pack zip: Box Insert (health report, Thyrocare blood report if booked, box insert), Stickers (outer box + sachet), Ops Use (picking + packing sheets).
            </p>
            {error && <p className="text-[10px] text-red-600">{error}</p>}
        </div>
    );
}

function StickerSheetRow({
    orderId,
    asset,
    kitDays,
    disabled,
    onRefresh,
}: {
    orderId: string;
    asset?: StickerAssetState;
    kitDays?: number;
    disabled: boolean;
    onRefresh: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const [localError, setLocalError] = useState('');
    const status = asset?.status ?? 'idle';

    const startGenerate = async () => {
        setBusy(true);
        setLocalError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${orderId}/stickers/generate`, {
                method: 'POST',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? 'Could not start generation');
            onRefresh();
        } catch (e) {
            setLocalError(e instanceof Error ? e.message : 'Failed');
        } finally {
            setBusy(false);
        }
    };

    const stopGenerate = async () => {
        setBusy(true);
        setLocalError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${orderId}/stickers/reset`, {
                method: 'POST',
            });
            if (!res.ok) throw new Error('Could not stop generation');
            onRefresh();
        } catch (e) {
            setLocalError(e instanceof Error ? e.message : 'Failed');
        } finally {
            setBusy(false);
        }
    };

    const download = async () => {
        setBusy(true);
        setLocalError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${orderId}/stickers/download`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? 'Download failed');
            const a = document.createElement('a');
            a.href = data.url;
            a.download = data.filename ?? 'SACHET_SHEETS.pdf';
            a.target = '_blank';
            a.rel = 'noopener';
            a.click();
        } catch (e) {
            setLocalError(e instanceof Error ? e.message : 'Download failed');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                    Sachet sticker sheets
                    {kitDays ? ` · ${kitDays} days (front + back pairs)` : ''}
                </span>
                <span className={`text-[10px] font-medium ${
                    status === 'ready' ? 'text-emerald-700' :
                    status === 'processing' ? 'text-amber-700' :
                    status === 'failed' ? 'text-red-600' : 'text-slate-400'
                }`}>
                    {stickerStatusLabel(status)}
                </span>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">
                One PDF per order: page 1 front, page 2 back, then the next day&apos;s pair.
            </p>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    disabled={disabled || busy || status === 'processing'}
                    onClick={startGenerate}
                    className="flex-1 min-w-[100px] px-2 py-1.5 rounded-md bg-purple-50 border border-purple-200 text-purple-900 text-[11px] font-semibold hover:bg-purple-100 disabled:opacity-50"
                >
                    {busy && status !== 'ready' ? '…' : status === 'ready' ? 'Regenerate' : 'Generate'}
                </button>
                {status === 'processing' && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={stopGenerate}
                        className="px-2 py-1.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold hover:bg-red-100 disabled:opacity-50"
                    >
                        {busy ? '…' : 'Stop'}
                    </button>
                )}
                {status === 'ready' && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={download}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                    >
                        <Download size={12} />
                        Download PDF
                    </button>
                )}
            </div>
            {asset?.error && status === 'failed' && (
                <p className="text-[10px] text-red-600">{asset.error}</p>
            )}
            {localError && <p className="text-[10px] text-red-600">{localError}</p>}
        </div>
    );
}

/**
 * Shown when a courier is booked but has handed us no label to print.
 *
 * NimbusPost's create-and-book call answers with `label_url: ""` every time, and nothing
 * arrives later either — 184 of their webhooks have been received and not one carries a label.
 * So for a NimbusPost shipment the label only exists in their dashboard, and the card used to
 * render nothing at all, leaving ops looking for a button that was never going to appear.
 *
 * RapidShyp returns a label URL on booking, so this never shows for one of theirs.
 */
function MissingLabelNote({ awb, dashboardUrl }: { awb: string | null; dashboardUrl: string }) {
    return (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 space-y-1">
            <p className="text-[11px] text-amber-800 leading-relaxed">
                <span className="font-semibold">No label from their API.</span> NimbusPost does not
                return one when booking. Print it from their dashboard.
            </p>
            <a
                href={dashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-[11px] font-semibold text-amber-900 hover:underline"
            >
                Open in NimbusPost{awb ? ` (${awb})` : ''} →
            </a>
        </div>
    );
}

// ── Delete order confirmation ─────────────────────────────────────────────────

/**
 * Deleting an order is irreversible and there is no soft-delete column, so this asks for the
 * UV order ID to be typed rather than offering a one-click confirm: ops works from a list that
 * can be several minutes stale, and typing the id off the row being deleted is the check that
 * catches the wrong row.
 *
 * A booked courier shipment comes back as a 409 from the API rather than being hidden here,
 * because the AWB lives with the courier — abandoning it is a real decision, so it gets its own
 * second confirmation.
 */
function DeleteOrderModal({
    order,
    onClose,
    onDeleted,
}: {
    order: OpsOrder;
    onClose: () => void;
    onDeleted: () => void;
}) {
    const expected = order.uvOrderId ?? order.id;
    const [typed, setTyped] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState('');
    const [bookedWith, setBookedWith] = useState<string[] | null>(null);

    const isPaidKit = !['pending', 'failed'].includes(order.status);

    const submit = async (force: boolean) => {
        if (deleting) return;
        setDeleting(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${order.id}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ confirm: typed.trim(), force }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (data.requiresForce) setBookedWith(data.bookedWith ?? []);
                throw new Error(data.error ?? 'Delete failed');
            }
            onDeleted();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Delete failed');
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
                <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
                    <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center shrink-0">
                            <Trash2 size={15} className="text-red-600" />
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-slate-900">Delete this order</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                                {expected} · {order.user.name}
                            </p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
                        <X size={16} />
                    </button>
                </div>

                <div className="px-5 py-4 space-y-3">
                    <p className="text-xs text-slate-600 leading-relaxed">
                        This cannot be undone. The order row and its courier booking logs are removed
                        permanently.
                    </p>
                    {isPaidKit && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
                            <p className="text-[11px] text-amber-800 leading-relaxed">
                                <span className="font-semibold">This counts as a paid kit.</span> Deleting it
                                moves {order.user.name}&apos;s journey back to unpaid and frees the cycle it paid
                                for, so they may be asked to pay for it again. Only do this for a test order or
                                a duplicate.
                            </p>
                        </div>
                    )}
                    {bookedWith && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
                            <p className="text-[11px] text-red-800 leading-relaxed">
                                <span className="font-semibold">
                                    A {bookedWith.join(' and ')} shipment is booked.
                                </span>{' '}
                                The AWB stays with the courier and will not be cancelled. Cancel it on their
                                dashboard first unless this was a test booking.
                            </p>
                        </div>
                    )}

                    <div>
                        <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                            Type <span className="font-mono text-slate-700 normal-case">{expected}</span> to confirm
                        </label>
                        <input
                            value={typed}
                            onChange={(e) => setTyped(e.target.value)}
                            autoFocus
                            spellCheck={false}
                            placeholder={expected}
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:border-red-400"
                        />
                    </div>

                    {error && !bookedWith && <p className="text-xs text-red-600">{error}</p>}
                </div>

                <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={deleting || typed.trim() !== expected}
                        onClick={() => submit(bookedWith !== null)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
                    >
                        {deleting && <Loader2 size={13} className="animate-spin" />}
                        {deleting
                            ? 'Deleting…'
                            : bookedWith
                              ? 'Delete anyway'
                              : 'Delete order'}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Expanded row / detail panel ───────────────────────────────────────────────

function OrderDetail({
    order,
    onUpdated,
    onDeleted,
    onToast,
}: {
    order: OpsOrder;
    onUpdated: (updated: OpsOrder) => void;
    onDeleted: (order: OpsOrder) => void;
    onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
    const [status, setStatus] = useState(order.status);
    const [tracking, setTracking] = useState(order.trackingNumber ?? '');
    const [notes, setNotes] = useState(order.opsNotes ?? '');
    const [addressLine, setAddressLine] = useState(order.shippingAddress ?? '');
    const [city, setCity] = useState(order.shippingCity ?? '');
    const [state, setState] = useState(order.shippingState ?? '');
    const [pincode, setPincode] = useState(order.shippingPincode ?? '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [allowedNext, setAllowedNext] = useState<string[]>([]);
    const [stickerPoll, setStickerPoll] = useState(0);
    const [bookingModalOpen, setBookingModalOpen] = useState(false);
    const [nimbusBookingModalOpen, setNimbusBookingModalOpen] = useState(false);
    const [shiprocketBookingModalOpen, setShiprocketBookingModalOpen] = useState(false);
    const [editingStack, setEditingStack] = useState(false);
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [rapidshypCharge, setRapidshypCharge] = useState<ShippingChargeState>({
        status: 'loading',
        chargeInr: null,
        courierName: null,
        courierCount: 0,
        reason: null,
    });
    const [nimbusCharge, setNimbusCharge] = useState<ShippingChargeState>({
        status: 'loading',
        chargeInr: null,
        courierName: null,
        courierCount: 0,
        reason: null,
    });
    const [shiprocketCharge, setShiprocketCharge] = useState<ShippingChargeState>({
        status: 'loading',
        chargeInr: null,
        courierName: null,
        courierCount: 0,
        reason: null,
    });

    const isRebook = Boolean(order.rapidshypShipment || order.rapidshypBookingError);
    const isNimbusRebook = Boolean(order.nimbuspostShipment || order.nimbuspostBookingError);
    const isShiprocketRebook = Boolean(order.shiprocketShipment || order.shiprocketBookingError);

    const refreshStickerStatus = useCallback(async () => {
        const res = await fetch(`/api/admin/ops/orders/${order.id}/stickers/status`);
        if (!res.ok) return;
        const data = await res.json();
        onUpdated({
            ...order,
            uvPatientId: data.uvPatientId ?? order.uvPatientId,
            hasPaidStack: data.hasPaidStack,
            stickerAssets: { combined: data.combined },
            ipdStack: order.ipdStack
                ? { ...order.ipdStack, kitDays: data.kitDays ?? order.ipdStack.kitDays }
                : order.ipdStack,
        });
    }, [order, onUpdated]);

    useEffect(() => {
        const combined = order.stickerAssets?.combined?.status;
        if (combined !== 'processing') return;
        const t = setInterval(() => {
            refreshStickerStatus();
        }, 2500);
        return () => clearInterval(t);
    }, [order.stickerAssets?.combined?.status, refreshStickerStatus, stickerPoll]);

    // Load allowed transitions
    useEffect(() => {
        fetch(`/api/admin/ops/orders/${order.id}`)
            .then((r) => r.json())
            .then((d) => setAllowedNext(d.allowedNext ?? []));
    }, [order.id, order.status]);

    // Estimated shipping charges per courier provider (cheapest serviceable rate).
    useEffect(() => {
        if (!['READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED'].includes(order.status)) return;

        let cancelled = false;
        const mapCharge = (data: {
            available?: boolean;
            chargeInr?: number | null;
            courierName?: string | null;
            courierCount?: number;
            unavailableReason?: string | null;
        }): ShippingChargeState => {
            if (data.available && typeof data.chargeInr === 'number') {
                return {
                    status: 'available',
                    chargeInr: data.chargeInr,
                    courierName: data.courierName ?? null,
                    courierCount: data.courierCount ?? 0,
                    reason: null,
                };
            }
            return {
                status: 'unavailable',
                chargeInr: null,
                courierName: null,
                courierCount: 0,
                reason: data.unavailableReason ?? 'Shipping charge unavailable',
            };
        };

        setRapidshypCharge((s) => ({ ...s, status: 'loading' }));
        setNimbusCharge((s) => ({ ...s, status: 'loading' }));

        fetch(`/api/admin/ops/orders/${order.id}/rapidshyp/rates`)
            .then(async (r) => {
                const data = await r.json().catch(() => ({}));
                if (cancelled) return;
                if (!r.ok) {
                    setRapidshypCharge({
                        status: 'unavailable',
                        chargeInr: null,
                        courierName: null,
                        courierCount: 0,
                        reason: (data as { error?: string }).error ?? 'Shipping charge unavailable',
                    });
                    return;
                }
                setRapidshypCharge(mapCharge(data));
            })
            .catch(() => {
                if (!cancelled) {
                    setRapidshypCharge({
                        status: 'unavailable',
                        chargeInr: null,
                        courierName: null,
                        courierCount: 0,
                        reason: 'Shipping charge unavailable',
                    });
                }
            });

        fetch(`/api/admin/ops/orders/${order.id}/shiprocket/rates`)
            .then(async (r) => {
                const data = await r.json().catch(() => ({}));
                if (cancelled) return;
                if (!r.ok) {
                    setShiprocketCharge({
                        status: 'unavailable',
                        chargeInr: null,
                        courierName: null,
                        courierCount: 0,
                        reason: (data as { error?: string }).error ?? 'Shipping charge unavailable',
                    });
                    return;
                }
                setShiprocketCharge(mapCharge(data));
            })
            .catch(() => {
                if (!cancelled) {
                    setShiprocketCharge({
                        status: 'unavailable',
                        chargeInr: null,
                        courierName: null,
                        courierCount: 0,
                        reason: 'Shipping charge unavailable',
                    });
                }
            });

        fetch(`/api/admin/ops/orders/${order.id}/nimbuspost/rates`)
            .then(async (r) => {
                const data = await r.json().catch(() => ({}));
                if (cancelled) return;
                if (!r.ok) {
                    setNimbusCharge({
                        status: 'unavailable',
                        chargeInr: null,
                        courierName: null,
                        courierCount: 0,
                        reason: (data as { error?: string }).error ?? 'Shipping charge unavailable',
                    });
                    return;
                }
                setNimbusCharge(mapCharge(data));
            })
            .catch(() => {
                if (!cancelled) {
                    setNimbusCharge({
                        status: 'unavailable',
                        chargeInr: null,
                        courierName: null,
                        courierCount: 0,
                        reason: 'Shipping charge unavailable',
                    });
                }
            });

        return () => {
            cancelled = true;
        };
    }, [order.id, order.status, order.shippingPincode, order.shippingAddress]);

    const save = async () => {
        setSaving(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${order.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    status: status !== order.status ? status : undefined,
                    trackingNumber: tracking || undefined,
                    opsNotes: notes || undefined,
                    shippingAddress: addressLine !== (order.shippingAddress ?? '') ? (addressLine || null) : undefined,
                    shippingCity: city !== (order.shippingCity ?? '') ? (city || null) : undefined,
                    shippingState: state !== (order.shippingState ?? '') ? (state || null) : undefined,
                    shippingPincode: pincode !== (order.shippingPincode ?? '') ? (pincode || null) : undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? 'Save failed');
            onUpdated({ ...order, ...data.order });
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Save failed');
        } finally {
            setSaving(false);
        }
    };


    const quickAdvance = async (nextStatus: string) => {
        setSaving(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/ops/orders/${order.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: nextStatus }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? 'Update failed');
            setStatus(nextStatus);
            setAllowedNext([]);
            onUpdated({ ...order, ...data.order });
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Update failed');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-slate-50 border-t border-slate-100 px-6 py-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* Column 1 — Status & actions */}
                <div className="space-y-4">
                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Status</p>
                        <select
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:border-teal-400"
                        >
                            <option value={order.status}>{STATUS_CONFIG[order.status]?.label ?? order.status} (current)</option>
                            {ALL_OPS_STATUSES.filter((s) => s !== order.status).map((s) => (
                                <option key={s} value={s}>{STATUS_CONFIG[s]?.label ?? s}</option>
                            ))}
                        </select>
                    </div>

                    {allowedNext.length > 0 && (
                        <div>
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Quick Advance</p>
                            <div className="flex flex-wrap gap-2">
                                {allowedNext.map((next) => (
                                    <button
                                        key={next}
                                        type="button"
                                        disabled={saving}
                                        onClick={() => quickAdvance(next)}
                                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50 transition"
                                    >
                                        → {STATUS_CONFIG[next]?.label ?? next}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Tracking Number</p>
                        <input
                            value={tracking}
                            onChange={(e) => setTracking(e.target.value)}
                            placeholder="AWB / courier tracking no. (auto-filled by RapidShyp)"
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:border-teal-400"
                        />
                    </div>

                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Delivery Address</p>
                        <textarea
                            value={addressLine}
                            onChange={(e) => setAddressLine(e.target.value)}
                            rows={2}
                            placeholder="Flat/house no., street, area"
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm resize-none focus:outline-none focus:border-teal-400 mb-2"
                        />
                        <div className="grid grid-cols-3 gap-2">
                            <input
                                value={city}
                                onChange={(e) => setCity(e.target.value)}
                                placeholder="City"
                                className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs focus:outline-none focus:border-teal-400"
                            />
                            <input
                                value={state}
                                onChange={(e) => setState(e.target.value)}
                                placeholder="State"
                                className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs focus:outline-none focus:border-teal-400"
                            />
                            <input
                                value={pincode}
                                onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                placeholder="Pincode"
                                className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs focus:outline-none focus:border-teal-400"
                            />
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1">
                            Used to book the RapidShyp courier. Correct here if a booking fails or the customer flags a wrong address.
                        </p>
                    </div>

                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Ops Notes</p>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={3}
                            placeholder="Internal notes (not visible to customer)"
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm resize-none focus:outline-none focus:border-teal-400"
                        />
                    </div>

                    {error && <p className="text-xs text-red-600">{error}</p>}

                    <button
                        type="button"
                        disabled={saving}
                        onClick={save}
                        className="w-full rounded-lg bg-teal-600 text-white py-2 text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition"
                    >
                        {saving ? 'Saving…' : 'Save Changes'}
                    </button>

                    <div className="pt-1 border-t border-slate-200">
                        <button
                            type="button"
                            onClick={() => setDeleteModalOpen(true)}
                            className="mt-3 flex items-center justify-center gap-1.5 w-full rounded-lg border border-red-200 bg-white text-red-600 py-2 text-xs font-semibold hover:bg-red-50 hover:border-red-300 transition"
                        >
                            <Trash2 size={13} />
                            Delete order
                        </button>
                        <p className="text-[10px] text-slate-400 mt-1.5 text-center">
                            Permanent. For test orders and duplicates.
                        </p>
                    </div>
                </div>

                {/* Column 2 — Order details */}
                <div className="space-y-4">
                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Order Info</p>
                        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100">
                            {[
                                ['UV Order ID', order.uvOrderId ?? '—'],
                                ['Patient ID', order.uvPatientId ?? order.user.uvPatientId ?? '—'],
                                ['Razorpay ID', order.orderId ?? '—'],
                                ['Amount', fmt(order.amount)],
                                ['Customer', order.user.name],
                                ['Phone', order.user.phoneNumber],
                                ['Ordered', fmtDate(order.createdAt)],
                                ['Dispatched', fmtDate(order.dispatchedAt)],
                                ['Delivered', fmtDate(order.deliveryDate)],
                                ['Day 1', order.day1ConfirmedAt ? `${fmtDate(order.day1ConfirmedAt)} via ${order.day1ConfirmedBy ?? '?'}` : '—'],
                            ].map(([k, v]) => (
                                <div key={k} className="flex justify-between gap-3 px-3 py-2 text-xs">
                                    <span className="text-slate-400 shrink-0">{k}</span>
                                    <span className="text-slate-700 font-medium text-right truncate max-w-[55%]">{v}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Address</p>
                        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                            {order.shippingAddress ? (
                                <div className="space-y-1">
                                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">Delivery address (given at checkout)</p>
                                    <p className="text-xs text-slate-700 font-medium">{order.shippingAddress}</p>
                                    <p className="text-xs text-slate-700">
                                        {[order.shippingCity, order.shippingState, order.shippingPincode].filter(Boolean).join(', ') || '—'}
                                    </p>
                                    {(order.shippingName || order.shippingPhone) && (
                                        <p className="text-[10px] text-slate-400 mt-1">
                                            {[order.shippingName, order.shippingPhone].filter(Boolean).join(' · ')}
                                        </p>
                                    )}
                                </div>
                            ) : order.thyrocareAddress?.mainAddress ? (
                                <div className="space-y-2">
                                    <div>
                                        <p className="text-[10px] text-slate-400 uppercase tracking-wide">Main address</p>
                                        <p className="text-xs text-slate-700 font-medium">{order.thyrocareAddress.mainAddress}</p>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <p className="text-[10px] text-slate-400 uppercase tracking-wide">City</p>
                                            <p className="text-xs text-slate-700 font-medium">{order.thyrocareAddress.city || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-slate-400 uppercase tracking-wide">State</p>
                                            <p className="text-xs text-slate-700 font-medium">{order.thyrocareAddress.state || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-slate-400 uppercase tracking-wide">Pincode</p>
                                            <p className="text-xs text-slate-700 font-medium">{order.thyrocareAddress.pincode || '—'}</p>
                                        </div>
                                    </div>
                                    <p className="text-[10px] text-slate-400 italic">
                                        From Thyrocare home-collection booking — may not match kit delivery address.
                                    </p>
                                </div>
                            ) : order.thyrocareAddress?.fullAddress ? (
                                <div className="space-y-1">
                                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">From blood test booking</p>
                                    <p className="text-xs text-slate-700 font-medium">{order.thyrocareAddress.fullAddress}</p>
                                </div>
                            ) : order.city ? (
                                <p className="text-xs text-slate-700 font-medium">{order.city}</p>
                            ) : (
                                <p className="text-xs text-slate-400 italic">
                                    No address on file — only city is captured at onboarding, and this user hasn&apos;t provided one.
                                </p>
                            )}
                        </div>
                    </div>

                    {['READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED'].includes(order.status) && (
                        <div className="space-y-3">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                                Shipment
                            </p>

                            {/* RapidShyp */}
                            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">RapidShyp</p>
                                <ShippingChargeLine charge={rapidshypCharge} />
                                {order.rapidshypShipment ? (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center gap-1.5 text-emerald-700">
                                            <PackageCheck size={13} />
                                            <span className="text-xs font-semibold">
                                                {order.rapidshypShipment.courierName ?? 'Courier booked'}
                                            </span>
                                        </div>
                                        {order.rapidshypShipment.awb && (
                                            <p className="text-xs text-slate-700">
                                                AWB: <span className="font-mono font-medium">{order.rapidshypShipment.awb}</span>
                                            </p>
                                        )}
                                        {order.rapidshypShipment.previousShipmentId && (
                                            <p className="text-[10px] text-slate-400">
                                                Rebooked from prior shipment{' '}
                                                <span className="font-mono">{order.rapidshypShipment.previousShipmentId}</span>
                                                {order.rapidshypShipment.rebookedFrom?.awb
                                                    ? ` (AWB ${order.rapidshypShipment.rebookedFrom.awb})`
                                                    : ''}
                                            </p>
                                        )}
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            {order.rapidshypShipment.labelURL && (
                                                <a
                                                    href={order.rapidshypShipment.labelURL}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Shipping label →
                                                </a>
                                            )}
                                            {order.rapidshypShipment.manifestURL && (
                                                <a
                                                    href={order.rapidshypShipment.manifestURL}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Manifest →
                                                </a>
                                            )}
                                            {(order.rapidshypShipment.trackingURL || order.rapidshypShipment.awb) && (
                                                <a
                                                    href={
                                                        order.rapidshypShipment.trackingURL ||
                                                        `https://app.rapidshyp.com/t/${encodeURIComponent(order.rapidshypShipment.awb!)}`
                                                    }
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Track →
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-400 italic">
                                        Not booked yet — review and confirm the details before booking.
                                    </p>
                                )}
                                {order.rapidshypBookingError && (
                                    <p className="text-[11px] text-red-600">{order.rapidshypBookingError}</p>
                                )}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setBookingModalOpen(true);
                                    }}
                                    className="w-full px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition"
                                >
                                    {isRebook ? 'Re-book with RapidShyp' : 'Book with RapidShyp'}
                                </button>
                            </div>

                            {/* NimbusPost */}
                            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">NimbusPost</p>
                                <ShippingChargeLine charge={nimbusCharge} />
                                {order.nimbuspostShipment ? (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center gap-1.5 text-emerald-700">
                                            <PackageCheck size={13} />
                                            <span className="text-xs font-semibold">
                                                {order.nimbuspostShipment.courierName ?? 'Courier booked'}
                                            </span>
                                        </div>
                                        {order.nimbuspostShipment.awb && (
                                            <p className="text-xs text-slate-700">
                                                AWB: <span className="font-mono font-medium">{order.nimbuspostShipment.awb}</span>
                                            </p>
                                        )}
                                        {order.nimbuspostShipment.previousAwb && (
                                            <p className="text-[10px] text-slate-400">
                                                Rebooked from prior AWB{' '}
                                                <span className="font-mono">{order.nimbuspostShipment.previousAwb}</span>
                                            </p>
                                        )}
                                        {!order.nimbuspostShipment.labelURL && (
                                            <MissingLabelNote
                                                awb={order.nimbuspostShipment.awb}
                                                dashboardUrl={
                                                    order.nimbuspostShipment.trackingURL
                                                    || order.nimbuspostShipment.trackingShortURL
                                                    || 'https://app.nimbuspost.com/shipments'
                                                }
                                            />
                                        )}
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            {order.nimbuspostShipment.labelURL && (
                                                <a
                                                    href={order.nimbuspostShipment.labelURL}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Shipping label →
                                                </a>
                                            )}
                                            {(order.nimbuspostShipment.trackingURL || order.nimbuspostShipment.trackingShortURL) && (
                                                <a
                                                    href={order.nimbuspostShipment.trackingShortURL || order.nimbuspostShipment.trackingURL || '#'}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Track →
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-400 italic">
                                        Not booked yet — review and confirm the details before booking.
                                    </p>
                                )}
                                {order.nimbuspostBookingError && (
                                    <p className="text-[11px] text-red-600">{order.nimbuspostBookingError}</p>
                                )}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setNimbusBookingModalOpen(true);
                                    }}
                                    className="w-full px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition"
                                >
                                    {isNimbusRebook ? 'Re-book with NimbusPost' : 'Book with NimbusPost'}
                                </button>
                            </div>

                            {/* Shiprocket */}
                            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Shiprocket</p>
                                <ShippingChargeLine charge={shiprocketCharge} />
                                {order.shiprocketShipment ? (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center gap-1.5 text-emerald-700">
                                            <PackageCheck size={13} />
                                            <span className="text-xs font-semibold">
                                                {order.shiprocketShipment.courierName ?? 'Courier booked'}
                                            </span>
                                        </div>
                                        {order.shiprocketShipment.awb && (
                                            <p className="text-xs text-slate-700">
                                                AWB: <span className="font-mono font-medium">{order.shiprocketShipment.awb}</span>
                                            </p>
                                        )}
                                        {order.shiprocketShipment.previousAwb && (
                                            <p className="text-[10px] text-slate-400">
                                                Rebooked from prior AWB{' '}
                                                <span className="font-mono">{order.shiprocketShipment.previousAwb}</span>
                                            </p>
                                        )}
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            {order.shiprocketShipment.labelURL && (
                                                <a
                                                    href={order.shiprocketShipment.labelURL}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Shipping label →
                                                </a>
                                            )}
                                            {(order.shiprocketShipment.trackingURL || order.shiprocketShipment.awb) && (
                                                <a
                                                    href={
                                                        order.shiprocketShipment.trackingURL ||
                                                        `https://shiprocket.co/tracking/${order.shiprocketShipment.awb}`
                                                    }
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                                                >
                                                    Track →
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-400 italic">
                                        Not booked yet — review and confirm the details before booking.
                                    </p>
                                )}
                                {order.shiprocketBookingError && (
                                    <p className="text-[11px] text-red-600">{order.shiprocketBookingError}</p>
                                )}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setShiprocketBookingModalOpen(true);
                                    }}
                                    className="w-full px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition"
                                >
                                    {isShiprocketRebook ? 'Re-book with Shiprocket' : 'Book with Shiprocket'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Column 3 — Supplement stack & warehouse PDFs */}
                <div className="space-y-4">
                    <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                            Warehouse documents
                        </p>
                        {order.ipdStack ? (
                            <div className="flex flex-col gap-2">
                                <DownloadAllButton
                                    orderId={order.id}
                                    suffix={order.uvOrderId ?? order.id}
                                />
                                <DocRow
                                    orderId={order.id}
                                    type="box-insert"
                                    suffix={order.uvOrderId ?? order.id}
                                />
                                <DocRow
                                    orderId={order.id}
                                    type="outer-box-sticker"
                                    suffix={order.uvPatientId ?? order.user.uvPatientId ?? order.id}
                                />
                                {SHOW_DELIVERY_STICKER && (
                                    <DocRow
                                        orderId={order.id}
                                        type="delivery-sticker"
                                        suffix={order.uvPatientId ?? order.user.uvPatientId ?? order.id}
                                    />
                                )}
                                <DocRow
                                    orderId={order.id}
                                    type="packing-sheet-excel"
                                    suffix={order.uvOrderId ?? order.id}
                                />
                                <DocRow
                                    orderId={order.id}
                                    type="picking-sheet-excel"
                                    suffix={order.uvOrderId ?? order.id}
                                />
                                <StickerSheetRow
                                    orderId={order.id}
                                    asset={order.stickerAssets?.combined}
                                    kitDays={order.ipdStack?.kitDays}
                                    disabled={false}
                                    onRefresh={() => {
                                        setStickerPoll((n) => n + 1);
                                        refreshStickerStatus();
                                    }}
                                />
                            </div>
                        ) : (
                            <p className="text-xs text-slate-400 italic">
                                Generate after doctor-approved IPD stack exists.
                            </p>
                        )}
                    </div>
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                Supplement Stack
                            </p>
                            {order.ipdStack && !editingStack && (
                                <button
                                    type="button"
                                    onClick={() => setEditingStack(true)}
                                    className="text-[11px] font-semibold text-teal-700 hover:text-teal-800"
                                >
                                    Edit stack
                                </button>
                            )}
                        </div>
                        {editingStack ? (
                            <StackEditor
                                orderId={order.id}
                                onCancel={() => setEditingStack(false)}
                                onSaved={(data) => {
                                    onUpdated({
                                        ...order,
                                        ipdStack: data.ipdStack,
                                        stickerAssets: data.stickerAssets,
                                        opsNotes: data.opsNotes,
                                    });
                                    setNotes(data.opsNotes ?? '');
                                    setEditingStack(false);
                                    onToast('Supplement stack updated — sachet stickers reset, regenerate before shipping.', 'success');
                                }}
                                onToast={onToast}
                            />
                        ) : order.ipdStack ? (
                            <StackSection stack={order.ipdStack} />
                        ) : (
                            <p className="text-xs text-slate-400 italic">No approved IPD stack found for this user.</p>
                        )}
                    </div>
                </div>
            </div>

            {bookingModalOpen && (
                <RapidShypBookingModal
                    orderId={order.id}
                    mode={isRebook ? 'rebook' : 'book'}
                    onClose={() => setBookingModalOpen(false)}
                    onToast={onToast}
                    onBooked={(updated) => {
                        onUpdated({ ...order, ...updated });
                        setBookingModalOpen(false);
                    }}
                />
            )}
            {nimbusBookingModalOpen && (
                <NimbusPostBookingModal
                    orderId={order.id}
                    mode={isNimbusRebook ? 'rebook' : 'book'}
                    onClose={() => setNimbusBookingModalOpen(false)}
                    onToast={onToast}
                    onBooked={(updated) => {
                        onUpdated({ ...order, ...updated });
                        setNimbusBookingModalOpen(false);
                    }}
                />
            )}
            {deleteModalOpen && (
                <DeleteOrderModal
                    order={order}
                    onClose={() => setDeleteModalOpen(false)}
                    onDeleted={() => {
                        setDeleteModalOpen(false);
                        onToast(`Order ${order.uvOrderId ?? order.id} deleted.`, 'success');
                        onDeleted(order);
                    }}
                />
            )}
            {shiprocketBookingModalOpen && (
                <ShiprocketBookingModal
                    orderId={order.id}
                    mode={isShiprocketRebook ? 'rebook' : 'book'}
                    onClose={() => setShiprocketBookingModalOpen(false)}
                    onToast={onToast}
                    onBooked={(updated) => {
                        onUpdated({ ...order, ...updated });
                        setShiprocketBookingModalOpen(false);
                    }}
                />
            )}
        </div>
    );
}

// ── RapidShyp booking confirmation modal ────────────────────────────────────────

function RapidShypBookingModal({
    orderId,
    mode,
    onClose,
    onBooked,
    onToast,
}: {
    orderId: string;
    mode: 'book' | 'rebook';
    onClose: () => void;
    onBooked: (updated: Partial<OpsOrder>) => void;
    onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
    const [loading, setLoading] = useState(true);
    const [requestBody, setRequestBody] = useState<Record<string, unknown> | null>(null);
    const [previewError, setPreviewError] = useState('');
    const [booking, setBooking] = useState(false);
    const [bookError, setBookError] = useState('');
    const [pkgForm, setPkgForm] = useState({ packageWeight: '', packageLength: '', packageBreadth: '', packageHeight: '' });
    const [courierQuotes, setCourierQuotes] = useState<CourierOption[]>([]);
    const [cheapestCourierId, setCheapestCourierId] = useState<string | null>(null);
    const [selectedCourierId, setSelectedCourierId] = useState('');
    const [courierRatesLoading, setCourierRatesLoading] = useState(false);
    const [courierRatesReason, setCourierRatesReason] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch(`/api/admin/ops/orders/${orderId}/rapidshyp/preview${mode === 'rebook' ? '?rebook=1' : ''}`)
            .then(async (res) => {
                const data = await res.json();
                if (cancelled) return;
                if (!res.ok) {
                    setPreviewError(data.error ?? 'Could not build booking preview');
                } else {
                    setRequestBody(data.requestBody);
                    const pkg = data.requestBody?.packageDetails as Record<string, number> | undefined;
                    if (pkg) {
                        setPkgForm({
                            packageWeight: String(pkg.packageWeight ?? ''),
                            packageLength: String(pkg.packageLength ?? ''),
                            packageBreadth: String(pkg.packageBreadth ?? ''),
                            packageHeight: String(pkg.packageHeight ?? ''),
                        });
                    }
                }
            })
            .catch(() => { if (!cancelled) setPreviewError('Could not build booking preview'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [orderId, mode]);

    const pkgValues = {
        packageWeight: parseFloat(pkgForm.packageWeight),
        packageLength: parseFloat(pkgForm.packageLength),
        packageBreadth: parseFloat(pkgForm.packageBreadth),
        packageHeight: parseFloat(pkgForm.packageHeight),
    };
    const pkgValid = Object.values(pkgValues).every((v) => Number.isFinite(v) && v > 0);

    // Refresh courier options when package dims change; keep selection if still valid, else cheapest.
    useEffect(() => {
        if (!pkgValid) {
            setCourierQuotes([]);
            setCheapestCourierId(null);
            setSelectedCourierId('');
            setCourierRatesReason(null);
            return;
        }
        let cancelled = false;
        const t = setTimeout(() => {
            setCourierRatesLoading(true);
            const qs = new URLSearchParams({
                packageWeight: String(pkgValues.packageWeight),
                packageLength: String(pkgValues.packageLength),
                packageBreadth: String(pkgValues.packageBreadth),
                packageHeight: String(pkgValues.packageHeight),
            });
            fetch(`/api/admin/ops/orders/${orderId}/rapidshyp/rates?${qs}`)
                .then(async (res) => {
                    const data = await res.json().catch(() => ({}));
                    if (cancelled) return;
                    const quotes = Array.isArray(data.quotes) ? (data.quotes as CourierOption[]) : [];
                    const cheapestId = typeof data.cheapestId === 'string' ? data.cheapestId : quotes[0]?.id ?? null;
                    setCourierQuotes(quotes);
                    setCheapestCourierId(cheapestId);
                    setCourierRatesReason(data.unavailableReason ?? null);
                    setSelectedCourierId((prev) => {
                        if (prev && quotes.some((q) => q.id === prev)) return prev;
                        return cheapestId ?? '';
                    });
                })
                .catch(() => {
                    if (!cancelled) {
                        setCourierQuotes([]);
                        setCheapestCourierId(null);
                        setCourierRatesReason('Shipping charge unavailable');
                    }
                })
                .finally(() => {
                    if (!cancelled) setCourierRatesLoading(false);
                });
        }, 350);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch on typed package fields
    }, [orderId, pkgForm.packageWeight, pkgForm.packageLength, pkgForm.packageBreadth, pkgForm.packageHeight, pkgValid]);

    const confirm = async (e?: React.FormEvent | React.MouseEvent) => {
        e?.preventDefault();
        e?.stopPropagation();
        if (booking) return;
        if (!pkgValid) {
            setBookError('Enter a valid package weight and dimensions (all greater than 0).');
            return;
        }
        setBooking(true);
        setBookError('');
        const endpoint =
            mode === 'rebook'
                ? `/api/admin/ops/orders/${orderId}/rapidshyp/rebook`
                : `/api/admin/ops/orders/${orderId}/rapidshyp`;
        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...pkgValues,
                    courierCode: selectedCourierId || undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? (mode === 'rebook' ? 'Rebook failed' : 'Booking failed'));
            onToast(
                mode === 'rebook'
                    ? `Rebooked with RapidShyp${data.order?.trackingNumber ? ` · AWB ${data.order.trackingNumber}` : ''}`
                    : `Booked with RapidShyp${data.order?.trackingNumber ? ` · AWB ${data.order.trackingNumber}` : ''}`,
                'success',
            );
            onBooked(data.order);
        } catch (err) {
            const message = err instanceof Error ? err.message : (mode === 'rebook' ? 'Rebook failed' : 'Booking failed');
            setBookError(message);
            onToast(message, 'error');
        } finally {
            setBooking(false);
        }
    };

    const addr = requestBody?.shippingAddress as Record<string, unknown> | undefined;
    const items = (requestBody?.orderItems as Array<Record<string, unknown>> | undefined) ?? [];
    const selectedCourier = courierQuotes.find((q) => q.id === selectedCourierId) ?? null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!booking) onClose();
            }}
        >
            <div
                className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[85vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                        {mode === 'rebook' ? 'Confirm RapidShyp rebook' : 'Confirm RapidShyp booking'}
                    </h3>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            if (!booking) onClose();
                        }}
                        className="text-slate-400 hover:text-slate-600 text-sm"
                    >
                        ✕
                    </button>
                </div>

                <form
                    onSubmit={confirm}
                    className="contents"
                >
                    <div className="px-5 py-4 space-y-4">
                        {loading ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 size={18} className="animate-spin text-teal-600" />
                            </div>
                        ) : previewError ? (
                            <p className="text-sm text-red-600">{previewError}</p>
                        ) : (
                            <>
                                <p className="text-xs text-slate-500">
                                    {mode === 'rebook'
                                        ? 'Creates a new RapidShyp booking (works after a cancelled shipment). Review details, then confirm.'
                                        : 'This is exactly what will be sent to RapidShyp. Review it, then confirm to book the courier and generate the AWB.'}
                                </p>

                                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                                    {[
                                        ['Order ID', requestBody?.orderId],
                                        ['Order date', requestBody?.orderDate],
                                        ['Payment method', requestBody?.paymentMethod],
                                        ['Order value', requestBody?.totalOrderValue != null ? fmt(Number(requestBody.totalOrderValue)) : '—'],
                                        ['Pickup location', requestBody?.pickupAddressName],
                                        [
                                            'Courier',
                                            selectedCourier
                                                ? `${selectedCourier.courierName ?? selectedCourier.id}${
                                                    selectedCourierId === cheapestCourierId ? ' (cheapest)' : ''
                                                  } · ${fmtCharge(selectedCourier.chargeInr)}`
                                                : selectedCourierId || 'Provider default',
                                        ],
                                        ['Pinned via', 'de-allocate + assign AWB'],
                                    ].map(([k, v]) => (
                                        <div key={k as string} className="flex justify-between gap-3 px-3 py-2 text-xs">
                                            <span className="text-slate-400 shrink-0">{String(k)}</span>
                                            <span className="text-slate-700 font-medium text-right">{String(v ?? '—')}</span>
                                        </div>
                                    ))}
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Ship to</p>
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 space-y-0.5">
                                        <p className="font-semibold">{[addr?.firstName, addr?.lastName].filter(Boolean).join(' ')}</p>
                                        <p>{String(addr?.addressLine1 ?? '')}</p>
                                        {addr?.addressLine2 ? <p>{String(addr.addressLine2)}</p> : null}
                                        <p>Pincode: {String(addr?.pinCode ?? '—')}</p>
                                        <p>Phone: {String(addr?.phone ?? '—')}</p>
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Items ({items.length})
                                    </p>
                                    <div className="space-y-1">
                                        {items.map((item, i) => (
                                            <div key={i} className="flex justify-between text-xs rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5">
                                                <span className="text-slate-700">{String(item.itemName)}</span>
                                                <span className="text-slate-400">×{String(item.units)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Package weight &amp; dimensions
                                    </p>
                                    <p className="text-[10px] text-slate-400 mb-2">
                                        Enter the actual box for this shipment — sent to RapidShyp exactly as typed here.
                                    </p>
                                    <div className="grid grid-cols-4 gap-2">
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Weight (gm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageWeight}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageWeight: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Length (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageLength}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageLength: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Breadth (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageBreadth}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageBreadth: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Height (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageHeight}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageHeight: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <CourierSelector
                                    quotes={courierQuotes}
                                    cheapestId={cheapestCourierId}
                                    selectedId={selectedCourierId}
                                    onChange={setSelectedCourierId}
                                    loading={courierRatesLoading}
                                    unavailableReason={courierRatesReason}
                                />
                                <p className="text-[11px] leading-relaxed text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
                                    Prices are quoted on billed weight — the greater of actual and
                                    volumetric (L×B×H÷5000) — which is what the courier charges.
                                    RapidShyp assigns its own courier first, so booking then moves the
                                    shipment onto your choice; the AWB you end up with is the second one.
                                </p>

                                {bookError && <p className="text-xs text-red-600">{bookError}</p>}
                            </>
                        )}
                    </div>

                    <div className="px-5 py-4 border-t border-slate-100 flex gap-2">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                if (!booking) onClose();
                            }}
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading || booking || !requestBody || !pkgValid}
                            className="flex-1 px-3 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition"
                        >
                            {booking
                                ? (mode === 'rebook' ? 'Rebooking…' : 'Booking…')
                                : (mode === 'rebook' ? 'Confirm & Rebook' : 'Confirm & Book')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── NimbusPost booking confirmation modal ─────────────────────────────────────

function ShiprocketBookingModal({
    orderId,
    mode,
    onClose,
    onBooked,
    onToast,
}: {
    orderId: string;
    mode: 'book' | 'rebook';
    onClose: () => void;
    onBooked: (updated: Partial<OpsOrder>) => void;
    onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
    const [loading, setLoading] = useState(true);
    const [requestBody, setRequestBody] = useState<Record<string, unknown> | null>(null);
    const [previewError, setPreviewError] = useState('');
    const [booking, setBooking] = useState(false);
    const [bookError, setBookError] = useState('');
    const [pkgForm, setPkgForm] = useState({ packageWeight: '', packageLength: '', packageBreadth: '', packageHeight: '' });
    const [courierQuotes, setCourierQuotes] = useState<CourierOption[]>([]);
    const [cheapestCourierId, setCheapestCourierId] = useState<string | null>(null);
    const [selectedCourierId, setSelectedCourierId] = useState('');
    const [courierRatesLoading, setCourierRatesLoading] = useState(false);
    const [courierRatesReason, setCourierRatesReason] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch(`/api/admin/ops/orders/${orderId}/shiprocket/preview${mode === 'rebook' ? '?rebook=1' : ''}`)
            .then(async (res) => {
                const data = await res.json();
                if (cancelled) return;
                if (!res.ok) {
                    setPreviewError(data.error ?? 'Could not build booking preview');
                } else {
                    setRequestBody(data.requestBody);
                    // Shiprocket's body is flat, and its weight is in kilograms while this
                    // form works in grams like the other two couriers.
                    const pkg = data.requestBody as Record<string, number> | undefined;
                    if (pkg) {
                        setPkgForm({
                            packageWeight: String(Math.round(Number(pkg.weight ?? 0) * 1000) || ''),
                            packageLength: String(pkg.length ?? ''),
                            packageBreadth: String(pkg.breadth ?? ''),
                            packageHeight: String(pkg.height ?? ''),
                        });
                    }
                }
            })
            .catch(() => { if (!cancelled) setPreviewError('Could not build booking preview'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [orderId, mode]);

    const pkgValues = {
        packageWeight: parseFloat(pkgForm.packageWeight),
        packageLength: parseFloat(pkgForm.packageLength),
        packageBreadth: parseFloat(pkgForm.packageBreadth),
        packageHeight: parseFloat(pkgForm.packageHeight),
    };
    const pkgValid = Object.values(pkgValues).every((v) => Number.isFinite(v) && v > 0);

    useEffect(() => {
        if (!pkgValid) {
            setCourierQuotes([]);
            setCheapestCourierId(null);
            setSelectedCourierId('');
            setCourierRatesReason(null);
            return;
        }
        let cancelled = false;
        const t = setTimeout(() => {
            setCourierRatesLoading(true);
            const qs = new URLSearchParams({
                packageWeight: String(pkgValues.packageWeight),
                packageLength: String(pkgValues.packageLength),
                packageBreadth: String(pkgValues.packageBreadth),
                packageHeight: String(pkgValues.packageHeight),
            });
            fetch(`/api/admin/ops/orders/${orderId}/shiprocket/rates?${qs}`)
                .then(async (res) => {
                    const data = await res.json().catch(() => ({}));
                    if (cancelled) return;
                    const quotes = Array.isArray(data.quotes) ? (data.quotes as CourierOption[]) : [];
                    const cheapestId = typeof data.cheapestId === 'string' ? data.cheapestId : quotes[0]?.id ?? null;
                    setCourierQuotes(quotes);
                    setCheapestCourierId(cheapestId);
                    setCourierRatesReason(data.unavailableReason ?? null);
                    setSelectedCourierId((prev) => {
                        if (prev && quotes.some((q) => q.id === prev)) return prev;
                        return cheapestId ?? '';
                    });
                })
                .catch(() => {
                    if (!cancelled) {
                        setCourierQuotes([]);
                        setCheapestCourierId(null);
                        setCourierRatesReason('Shipping charge unavailable');
                    }
                })
                .finally(() => {
                    if (!cancelled) setCourierRatesLoading(false);
                });
        }, 350);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch on typed package fields
    }, [orderId, pkgForm.packageWeight, pkgForm.packageLength, pkgForm.packageBreadth, pkgForm.packageHeight, pkgValid]);

    const confirm = async (e?: React.FormEvent | React.MouseEvent) => {
        e?.preventDefault();
        e?.stopPropagation();
        if (booking) return;
        if (!pkgValid) {
            setBookError('Enter a valid package weight and dimensions (all greater than 0).');
            return;
        }
        setBooking(true);
        setBookError('');
        const endpoint =
            mode === 'rebook'
                ? `/api/admin/ops/orders/${orderId}/shiprocket/rebook`
                : `/api/admin/ops/orders/${orderId}/shiprocket`;
        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...pkgValues,
                    courierId: selectedCourierId || undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? (mode === 'rebook' ? 'Rebook failed' : 'Booking failed'));
            onToast(
                mode === 'rebook'
                    ? `Rebooked with Shiprocket${data.order?.trackingNumber ? ` · AWB ${data.order.trackingNumber}` : ''}`
                    : `Booked with Shiprocket${data.order?.trackingNumber ? ` · AWB ${data.order.trackingNumber}` : ''}`,
                'success',
            );
            onBooked(data.order);
        } catch (err) {
            const message = err instanceof Error ? err.message : (mode === 'rebook' ? 'Rebook failed' : 'Booking failed');
            setBookError(message);
            onToast(message, 'error');
        } finally {
            setBooking(false);
        }
    };

    const items = (requestBody?.order_items as Array<Record<string, unknown>> | undefined) ?? [];
    const selectedCourier = courierQuotes.find((q) => q.id === selectedCourierId) ?? null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!booking) onClose();
            }}
        >
            <div
                className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[85vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                        {mode === 'rebook' ? 'Confirm Shiprocket rebook' : 'Confirm Shiprocket booking'}
                    </h3>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            if (!booking) onClose();
                        }}
                        className="text-slate-400 hover:text-slate-600 text-sm"
                    >
                        ✕
                    </button>
                </div>

                <form onSubmit={confirm} className="contents">
                    <div className="px-5 py-4 space-y-4">
                        {loading ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 size={18} className="animate-spin text-teal-600" />
                            </div>
                        ) : previewError ? (
                            <p className="text-sm text-red-600">{previewError}</p>
                        ) : (
                            <>
                                <p className="text-xs text-slate-500">
                                    {mode === 'rebook'
                                        ? 'Creates a new Shiprocket booking under a new order id (works after a cancelled shipment). Review details, then confirm.'
                                        : 'This is exactly what will be sent to Shiprocket. Review it, then confirm to create the order, assign an AWB and fetch a label.'}
                                </p>

                                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                                    {[
                                        ['Order id', requestBody?.order_id],
                                        ['Order date', requestBody?.order_date],
                                        ['Payment method', requestBody?.payment_method],
                                        ['Pickup location', requestBody?.pickup_location],
                                        [
                                            'Courier',
                                            selectedCourier
                                                ? `${selectedCourier.courierName ?? selectedCourier.id}${
                                                    selectedCourierId === cheapestCourierId ? ' (cheapest)' : ''
                                                  } · ${fmtCharge(selectedCourier.chargeInr)}`
                                                : selectedCourierId || 'Provider default',
                                        ],
                                        ['courier_id', selectedCourierId || '—'],
                                    ].map(([k, v]) => (
                                        <div key={k as string} className="flex justify-between gap-3 px-3 py-2 text-xs">
                                            <span className="text-slate-400 shrink-0">{String(k)}</span>
                                            <span className="text-slate-700 font-medium text-right">{String(v ?? '—')}</span>
                                        </div>
                                    ))}
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Ship to</p>
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 space-y-0.5">
                                        <p className="font-semibold">{String(requestBody?.billing_customer_name ?? '')}</p>
                                        <p>{String(requestBody?.billing_address ?? '')}</p>
                                        {requestBody?.billing_address_2 ? <p>{String(requestBody.billing_address_2)}</p> : null}
                                        <p>
                                            {[requestBody?.billing_city, requestBody?.billing_state]
                                                .filter(Boolean)
                                                .map(String)
                                                .join(', ')}
                                            {requestBody?.billing_pincode != null ? ` · ${String(requestBody.billing_pincode)}` : ''}
                                        </p>
                                        <p>Phone: {String(requestBody?.billing_phone ?? '—')}</p>
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Items ({items.length})
                                    </p>
                                    <div className="space-y-1">
                                        {items.map((item, i) => (
                                            <div key={i} className="flex justify-between text-xs rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5">
                                                <span className="text-slate-700">{String(item.name)}</span>
                                                <span className="text-slate-400">×{String(item.units)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Package weight &amp; dimensions
                                    </p>
                                    <p className="text-[10px] text-slate-400 mb-2">
                                        Enter the actual box for this shipment — sent to Shiprocket exactly as typed here.
                                    </p>
                                    <div className="grid grid-cols-4 gap-2">
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Weight (gm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageWeight}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageWeight: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Length (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageLength}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageLength: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Breadth (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageBreadth}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageBreadth: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Height (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageHeight}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageHeight: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <CourierSelector
                                    quotes={courierQuotes}
                                    cheapestId={cheapestCourierId}
                                    selectedId={selectedCourierId}
                                    onChange={setSelectedCourierId}
                                    loading={courierRatesLoading}
                                    unavailableReason={courierRatesReason}
                                />

                                {bookError && <p className="text-xs text-red-600">{bookError}</p>}
                            </>
                        )}
                    </div>

                    <div className="px-5 py-4 border-t border-slate-100 flex gap-2">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                if (!booking) onClose();
                            }}
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading || booking || !requestBody || !pkgValid}
                            className="flex-1 px-3 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition"
                        >
                            {booking
                                ? (mode === 'rebook' ? 'Rebooking…' : 'Booking…')
                                : (mode === 'rebook' ? 'Confirm & Rebook' : 'Confirm & Book')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function NimbusPostBookingModal({
    orderId,
    mode,
    onClose,
    onBooked,
    onToast,
}: {
    orderId: string;
    mode: 'book' | 'rebook';
    onClose: () => void;
    onBooked: (updated: Partial<OpsOrder>) => void;
    onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
    const [loading, setLoading] = useState(true);
    const [requestBody, setRequestBody] = useState<Record<string, unknown> | null>(null);
    const [previewError, setPreviewError] = useState('');
    const [booking, setBooking] = useState(false);
    const [bookError, setBookError] = useState('');
    const [pkgForm, setPkgForm] = useState({ packageWeight: '', packageLength: '', packageBreadth: '', packageHeight: '' });
    const [courierQuotes, setCourierQuotes] = useState<CourierOption[]>([]);
    const [cheapestCourierId, setCheapestCourierId] = useState<string | null>(null);
    const [selectedCourierId, setSelectedCourierId] = useState('');
    const [courierRatesLoading, setCourierRatesLoading] = useState(false);
    const [courierRatesReason, setCourierRatesReason] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch(`/api/admin/ops/orders/${orderId}/nimbuspost/preview${mode === 'rebook' ? '?rebook=1' : ''}`)
            .then(async (res) => {
                const data = await res.json();
                if (cancelled) return;
                if (!res.ok) {
                    setPreviewError(data.error ?? 'Could not build booking preview');
                } else {
                    setRequestBody(data.requestBody);
                    const pkg = data.requestBody?.package as Record<string, number> | undefined;
                    if (pkg) {
                        setPkgForm({
                            packageWeight: String(pkg.weight ?? ''),
                            packageLength: String(pkg.length ?? ''),
                            packageBreadth: String(pkg.width ?? ''),
                            packageHeight: String(pkg.height ?? ''),
                        });
                    }
                }
            })
            .catch(() => { if (!cancelled) setPreviewError('Could not build booking preview'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [orderId, mode]);

    const pkgValues = {
        packageWeight: parseFloat(pkgForm.packageWeight),
        packageLength: parseFloat(pkgForm.packageLength),
        packageBreadth: parseFloat(pkgForm.packageBreadth),
        packageHeight: parseFloat(pkgForm.packageHeight),
    };
    const pkgValid = Object.values(pkgValues).every((v) => Number.isFinite(v) && v > 0);

    useEffect(() => {
        if (!pkgValid) {
            setCourierQuotes([]);
            setCheapestCourierId(null);
            setSelectedCourierId('');
            setCourierRatesReason(null);
            return;
        }
        let cancelled = false;
        const t = setTimeout(() => {
            setCourierRatesLoading(true);
            const qs = new URLSearchParams({
                packageWeight: String(pkgValues.packageWeight),
                packageLength: String(pkgValues.packageLength),
                packageBreadth: String(pkgValues.packageBreadth),
                packageHeight: String(pkgValues.packageHeight),
            });
            fetch(`/api/admin/ops/orders/${orderId}/nimbuspost/rates?${qs}`)
                .then(async (res) => {
                    const data = await res.json().catch(() => ({}));
                    if (cancelled) return;
                    const quotes = Array.isArray(data.quotes) ? (data.quotes as CourierOption[]) : [];
                    const cheapestId = typeof data.cheapestId === 'string' ? data.cheapestId : quotes[0]?.id ?? null;
                    setCourierQuotes(quotes);
                    setCheapestCourierId(cheapestId);
                    setCourierRatesReason(data.unavailableReason ?? null);
                    setSelectedCourierId((prev) => {
                        if (prev && quotes.some((q) => q.id === prev)) return prev;
                        return cheapestId ?? '';
                    });
                })
                .catch(() => {
                    if (!cancelled) {
                        setCourierQuotes([]);
                        setCheapestCourierId(null);
                        setCourierRatesReason('Shipping charge unavailable');
                    }
                })
                .finally(() => {
                    if (!cancelled) setCourierRatesLoading(false);
                });
        }, 350);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch on typed package fields
    }, [orderId, pkgForm.packageWeight, pkgForm.packageLength, pkgForm.packageBreadth, pkgForm.packageHeight, pkgValid]);

    const confirm = async (e?: React.FormEvent | React.MouseEvent) => {
        e?.preventDefault();
        e?.stopPropagation();
        if (booking) return;
        if (!pkgValid) {
            setBookError('Enter a valid package weight and dimensions (all greater than 0).');
            return;
        }
        setBooking(true);
        setBookError('');
        const endpoint =
            mode === 'rebook'
                ? `/api/admin/ops/orders/${orderId}/nimbuspost/rebook`
                : `/api/admin/ops/orders/${orderId}/nimbuspost`;
        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...pkgValues,
                    courierId: selectedCourierId || undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? (mode === 'rebook' ? 'Rebook failed' : 'Booking failed'));
            onToast(
                mode === 'rebook'
                    ? `Rebooked with NimbusPost${data.order?.trackingNumber ? ` · AWB ${data.order.trackingNumber}` : ''}`
                    : `Booked with NimbusPost${data.order?.trackingNumber ? ` · AWB ${data.order.trackingNumber}` : ''}`,
                'success',
            );
            onBooked(data.order);
        } catch (err) {
            const message = err instanceof Error ? err.message : (mode === 'rebook' ? 'Rebook failed' : 'Booking failed');
            setBookError(message);
            onToast(message, 'error');
        } finally {
            setBooking(false);
        }
    };

    const addr = requestBody?.shipping_address as Record<string, unknown> | undefined;
    const items = (requestBody?.items as Array<Record<string, unknown>> | undefined) ?? [];
    const selectedCourier = courierQuotes.find((q) => q.id === selectedCourierId) ?? null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!booking) onClose();
            }}
        >
            <div
                className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[85vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                        {mode === 'rebook' ? 'Confirm NimbusPost rebook' : 'Confirm NimbusPost booking'}
                    </h3>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            if (!booking) onClose();
                        }}
                        className="text-slate-400 hover:text-slate-600 text-sm"
                    >
                        ✕
                    </button>
                </div>

                <form onSubmit={confirm} className="contents">
                    <div className="px-5 py-4 space-y-4">
                        {loading ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 size={18} className="animate-spin text-teal-600" />
                            </div>
                        ) : previewError ? (
                            <p className="text-sm text-red-600">{previewError}</p>
                        ) : (
                            <>
                                <p className="text-xs text-slate-500">
                                    {mode === 'rebook'
                                        ? 'Creates a new NimbusPost booking (works after a cancelled shipment). Review details, then confirm.'
                                        : 'This is exactly what will be sent to NimbusPost. Review it, then confirm to book the courier and generate the AWB.'}
                                </p>

                                {/*
                                  * Worth knowing before picking NimbusPost over a courier that
                                  * costs a little more: they return no label when booking and
                                  * never send one afterwards, so it has to be printed from their
                                  * dashboard. RapidShyp hands one back with the AWB.
                                  */}
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                                    <p className="text-[11px] text-amber-800 leading-relaxed">
                                        <span className="font-semibold">No shipping label from NimbusPost.</span>{' '}
                                        Their API does not return one, so it has to be printed from
                                        the NimbusPost dashboard. Book with RapidShyp instead if you
                                        want the label here.
                                    </p>
                                </div>

                                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                                    {[
                                        ['Order number', requestBody?.order_number],
                                        ['Order type', requestBody?.order_type],
                                        ['Payment mode', requestBody?.payment_mode],
                                        ['Warehouse', requestBody?.warehouse_id],
                                        [
                                            'Courier',
                                            selectedCourier
                                                ? `${selectedCourier.courierName ?? selectedCourier.id}${
                                                    selectedCourierId === cheapestCourierId ? ' (cheapest)' : ''
                                                  } · ${fmtCharge(selectedCourier.chargeInr)}`
                                                : selectedCourierId || 'Provider default',
                                        ],
                                        ['courier_id', selectedCourierId || '—'],
                                    ].map(([k, v]) => (
                                        <div key={k as string} className="flex justify-between gap-3 px-3 py-2 text-xs">
                                            <span className="text-slate-400 shrink-0">{String(k)}</span>
                                            <span className="text-slate-700 font-medium text-right">{String(v ?? '—')}</span>
                                        </div>
                                    ))}
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Ship to</p>
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 space-y-0.5">
                                        <p className="font-semibold">{String(addr?.name ?? '')}</p>
                                        <p>{String(addr?.address ?? '')}</p>
                                        {addr?.address_opt ? <p>{String(addr.address_opt)}</p> : null}
                                        <p>
                                            {[addr?.city, addr?.state].filter(Boolean).join(', ')}
                                            {addr?.pincode != null ? ` · ${String(addr.pincode)}` : ''}
                                        </p>
                                        <p>Phone: {String(addr?.phone ?? '—')}</p>
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Items ({items.length})
                                    </p>
                                    <div className="space-y-1">
                                        {items.map((item, i) => (
                                            <div key={i} className="flex justify-between text-xs rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5">
                                                <span className="text-slate-700">{String(item.name)}</span>
                                                <span className="text-slate-400">×{String(item.qty)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Package weight &amp; dimensions
                                    </p>
                                    <p className="text-[10px] text-slate-400 mb-2">
                                        Enter the actual box for this shipment — sent to NimbusPost exactly as typed here.
                                    </p>
                                    <div className="grid grid-cols-4 gap-2">
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Weight (gm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageWeight}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageWeight: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Length (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageLength}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageLength: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Width (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageBreadth}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageBreadth: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-slate-400 block mb-1">Height (cm)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={pkgForm.packageHeight}
                                                onChange={(e) => setPkgForm((p) => ({ ...p, packageHeight: e.target.value }))}
                                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:border-teal-400"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <CourierSelector
                                    quotes={courierQuotes}
                                    cheapestId={cheapestCourierId}
                                    selectedId={selectedCourierId}
                                    onChange={setSelectedCourierId}
                                    loading={courierRatesLoading}
                                    unavailableReason={courierRatesReason}
                                />

                                {bookError && <p className="text-xs text-red-600">{bookError}</p>}
                            </>
                        )}
                    </div>

                    <div className="px-5 py-4 border-t border-slate-100 flex gap-2">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                if (!booking) onClose();
                            }}
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading || booking || !requestBody || !pkgValid}
                            className="flex-1 px-3 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition"
                        >
                            {booking
                                ? (mode === 'rebook' ? 'Rebooking…' : 'Booking…')
                                : (mode === 'rebook' ? 'Confirm & Rebook' : 'Confirm & Book')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function OpsPageInner() {
    const searchParams = useSearchParams();
    const initialQ = (searchParams.get('q') ?? '').trim();
    const [orders, setOrders] = useState<OpsOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState(initialQ);
    const [activeGroup, setActiveGroup] = useState(0);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [total, setTotal] = useState(0);
    const [exporting, setExporting] = useState(false);
    const [toasts, setToasts] = useState<Toast[]>([]);
    const toastId = useRef(0);
    const deepLinkApplied = useRef(false);

    const toast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
        const id = ++toastId.current;
        setToasts((prev) => [...prev, { id, msg, type }]);
        setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4500);
    }, []);

    const removeToast = useCallback((id: number) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const markOrderOpened = useCallback((order: OpsOrder) => {
        if (order.isOpened !== false) return;
        setOrders((prev) =>
            prev.map((o) => (o.id === order.id ? { ...o, isOpened: true } : o)),
        );
        void markAdminItemOpened('order', order.id);
    }, []);

    const fetchOrders = useCallback(async (q = search, groupIdx = activeGroup) => {
        setLoading(true);
        const statuses = STATUS_GROUPS[groupIdx].statuses;
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (statuses.length) params.set('status', statuses.join(','));
        try {
            const res = await fetch(`/api/admin/ops/orders?${params}`);
            const data = await res.json();
            const nextOrders: OpsOrder[] = data.orders ?? [];
            setOrders(nextOrders);
            setTotal(data.pagination?.total ?? 0);

            // Deep link from WhatsApp/admin email: `/admin/ops?q=UV…`
            if (!deepLinkApplied.current && initialQ && nextOrders.length > 0) {
                deepLinkApplied.current = true;
                const match =
                    nextOrders.find((o) => o.uvOrderId === initialQ) ||
                    nextOrders.find((o) => o.id === initialQ) ||
                    nextOrders[0];
                if (match) {
                    setExpandedId(match.id);
                    markOrderOpened(match);
                }
            }
        } finally {
            setLoading(false);
        }
    }, [search, activeGroup, initialQ, markOrderOpened]);

    useEffect(() => { fetchOrders(); }, [fetchOrders]);

    const handleExpand = (order: OpsOrder) => {
        const willOpen = expandedId !== order.id;
        setExpandedId(willOpen ? order.id : null);
        if (willOpen) markOrderOpened(order);
    };

    const handleGroupChange = (idx: number) => {
        setActiveGroup(idx);
        setExpandedId(null);
        fetchOrders(search, idx);
    };

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        fetchOrders(search, activeGroup);
    };

    async function handleExport() {
        if (exporting) return;
        setExporting(true);
        try {
            const statuses = STATUS_GROUPS[activeGroup].statuses;
            const params = new URLSearchParams({ limit: '10000' });
            if (search) params.set('q', search);
            if (statuses.length) params.set('status', statuses.join(','));
            const res = await fetch(`/api/admin/ops/orders?${params}`);
            const data = await res.json();
            const { exportOpsPdf } = await import('../adminExportPdf');
            exportOpsPdf(data.orders ?? []);
        } finally {
            setExporting(false);
        }
    }

    const handleOrderUpdated = (updated: OpsOrder) => {
        setOrders((prev) => prev.map((o) => o.id === updated.id ? { ...o, ...updated, user: updated.user ?? o.user, ipdStack: updated.ipdStack ?? o.ipdStack } : o));
    };

    const handleOrderDeleted = (deleted: OpsOrder) => {
        setExpandedId((cur) => (cur === deleted.id ? null : cur));
        setOrders((prev) => prev.filter((o) => o.id !== deleted.id));
        setTotal((n) => Math.max(0, n - 1));
    };

    return (
        <div className="space-y-6 max-w-screen-xl">
            <Toaster toasts={toasts} remove={removeToast} />
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                        <Package size={22} className="text-teal-600" />
                        Ops
                    </h1>
                    <p className="text-slate-500 text-sm mt-0.5">{total} orders · payment confirmed → dispatch pipeline</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => fetchOrders()}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                    >
                        <RefreshCw size={14} />
                        Refresh
                    </button>
                    <button
                        type="button"
                        onClick={handleExport}
                        disabled={exporting}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                        {exporting ? 'Generating…' : 'Export PDF'}
                    </button>
                </div>
            </div>

            {/* Status group tabs */}
            <div className="flex gap-1 flex-wrap">
                {STATUS_GROUPS.map((g, idx) => (
                    <button
                        key={idx}
                        type="button"
                        onClick={() => handleGroupChange(idx)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                            activeGroup === idx
                                ? 'bg-teal-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                    >
                        {g.label}
                    </button>
                ))}
            </div>

            {/* Search */}
            <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1 max-w-sm">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search by order ID, name, phone…"
                        className="w-full pl-8 pr-4 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-teal-400"
                    />
                </div>
                <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 transition"
                >
                    Search
                </button>
            </form>

            {/* Orders table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-16">
                        <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                    </div>
                ) : orders.length === 0 ? (
                    <div className="text-center py-16 text-slate-400 text-sm">No orders found.</div>
                ) : (
                    <div>
                        {/* Table header */}
                        <div className="hidden md:grid grid-cols-[1.4fr_1.2fr_1fr_1fr_1fr_0.5fr] gap-4 px-6 py-3 border-b border-slate-100 bg-slate-50">
                            {['UV Order ID', 'Customer', 'Amount', 'Status', 'Created', ''].map((h) => (
                                <span key={h} className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">{h}</span>
                            ))}
                        </div>

                        {orders.map((order) => {
                            const isOpen = expandedId === order.id;
                            const unread = order.isOpened === false;
                            return (
                                <div key={order.id} className="border-b border-slate-100 last:border-0">
                                    {/* Row */}
                                    <button
                                        type="button"
                                        onClick={() => handleExpand(order)}
                                        className={`w-full text-left grid grid-cols-1 md:grid-cols-[1.4fr_1.2fr_1fr_1fr_1fr_0.5fr] gap-2 md:gap-4 px-6 py-4 hover:bg-slate-50 transition-colors ${unread ? 'bg-teal-50/50' : ''}`}
                                    >
                                        {/* UV Order ID */}
                                        <div className="flex flex-col min-w-0">
                                            <span className="inline-flex items-center gap-2 min-w-0">
                                                {unread && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" title="Unread" />
                                                )}
                                                <span className="text-sm font-mono font-semibold text-slate-800 truncate">
                                                    {order.uvOrderId ?? <span className="text-slate-400 font-sans font-normal">No UV ID</span>}
                                                </span>
                                            </span>
                                            <span className="text-[10px] text-slate-400 truncate">{order.orderId ?? order.id}</span>
                                        </div>
                                        {/* Customer */}
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-sm font-medium text-slate-800 truncate">{order.user.name}</span>
                                            <span className="text-[11px] text-slate-400">{order.user.phoneNumber}</span>
                                        </div>
                                        {/* Amount */}
                                        <div className="flex items-center">
                                            <span className="text-sm font-semibold text-slate-700">{fmt(order.amount)}</span>
                                        </div>
                                        {/* Status */}
                                        <div className="flex items-center">
                                            <StatusBadge status={order.status} />
                                        </div>
                                        {/* Created */}
                                        <div className="flex items-center">
                                            <span className="text-xs text-slate-400">
                                                {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                            </span>
                                        </div>
                                        {/* Expand toggle */}
                                        <div className="flex items-center justify-end">
                                            {isOpen
                                                ? <ChevronUp size={15} className="text-slate-400" />
                                                : <ChevronDown size={15} className="text-slate-400" />}
                                        </div>
                                    </button>

                                    {/* Expanded detail */}
                                    {isOpen && (
                                        <OrderDetail
                                            order={order}
                                            onUpdated={handleOrderUpdated}
                                            onDeleted={handleOrderDeleted}
                                            onToast={toast}
                                        />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

export default function OpsPage() {
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center py-24">
                    <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                </div>
            }
        >
            <OpsPageInner />
        </Suspense>
    );
}
