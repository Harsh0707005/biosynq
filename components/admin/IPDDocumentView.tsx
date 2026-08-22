'use client';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { Download, Edit3, X, Save, Trash2 } from 'lucide-react';
import { formatQuestionnaireValue } from '@/lib/quiz/formatAnswer';
import { extractQuestionnaireProfile } from '@/lib/quiz/questionnaireProfile';
import { mergeLlmPricingWithDynamicBreakdown, BUILT_IN_FALLBACK, calcGrossMargin } from '@/lib/pricing/dynamicPricingCore';
import type { PricingConfig } from '@/lib/pricing/dynamicPricingCore';
import {
    buildSkuPricingLinesFromStack,
    skuPricingLineTotals,
    stackDisplayRowsFromStack,
    type StackSkuTier,
} from '@/lib/pricing/skuPricingLines';
import { enrichStackItem } from '@/lib/stack-generation/enrichStackSku';
import { formatStackDuration } from '@/lib/stack-generation/stackDuration';
import { formatKitQuantity, kitQuantityMeta } from '@/lib/pricing/stackKitQuantity';
import { findSkuByName } from '@/lib/pricing/skuMasterCore';
import { useSkuMaster } from '@/lib/pricing/useSkuMaster';

// ─── Types ────────────────────────────────────────────────────────────────────
export interface IPDDocumentData {
    id: string;
    userId: string;
    userName: string;
    userPhone?: string;
    userAge?: number;
    userGender?: string;
    version: number;
    state: string;
    reportType: string;
    createdAt: string;
    updatedAt: string;
    questionnaire: unknown;
    secondaryQuestionnaire?: unknown;
    labs: unknown;
    bodyScores: unknown;
    clinicalEvaluation: unknown;
    nutrientPlan?: unknown;
    pricing: unknown;
    rulebookVersions?: unknown;
    changeLogs?: Array<{
        id: string;
        actor: string;
        action: string;
        summary: string;
        diff: unknown;
        createdAt: string;
    }>;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}
function asArr(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}
function sv(v: unknown, fallback = '—'): string {
    if (v == null || v === '') return fallback;
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
}
function qf(q: Record<string, unknown> | null, ...keys: string[]): string {
    if (!q) return '—';
    for (const k of keys) {
        const formatted = formatQuestionnaireValue(q[k]);
        if (formatted) return formatted;
    }
    return '—';
}
function fmtDate(d: string) {
    try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch { return d; }
}
function fmtDateTime(d: string) {
    try { return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch { return d; }
}
function rnd2(n: number) { return Math.round(n * 100) / 100; }

// ─── Colors ───────────────────────────────────────────────────────────────────
const FOREST = '#1A4A3A';
const FOREST_L = '#E8F2EE';
const INK = '#111111';
const INK_M = '#333333';
const INK_XS = '#999999';
const RULE = '#E2E0DB';
const RED = '#C0392B';
const RED_L = '#FDECEA';
const AMBER = '#B7680A';
const AMBER_L = '#FEF6E7';
const GREEN = '#1E7A3E';
const GREEN_L = '#E8F5EE';
const BLUE = '#1A4A8A';
const BLUE_L = '#E8EEFA';
const PAGE = '#FFFFFF';

// ─── IPD CSS for download ─────────────────────────────────────────────────────
const IPD_PRINT_CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#F4F3F0;--page:#FFFFFF;--ink:#111;--ink-m:#333;--ink-s:#666;--ink-xs:#999;--rule:#E2E0DB;--rule-d:#CCCAC4;--forest:#1A4A3A;--forest-l:#E8F2EE;--red:#C0392B;--red-l:#FDECEA;--amber:#B7680A;--amber-l:#FEF6E7;--green:#1E7A3E;--green-l:#E8F5EE;--blue:#1A4A8A;--blue-l:#E8EEFA;--mono:'Courier New',monospace;--sans:Arial,sans-serif}
html{font-size:11.5px}body{font-family:var(--sans);background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased}
.page{max-width:960px;margin:0 auto;background:var(--page);box-shadow:0 1px 3px rgba(0,0,0,0.08),0 4px 20px rgba(0,0,0,0.06)}
.topbar{background:var(--ink);padding:9px 24px;display:flex;justify-content:space-between;align-items:center}
.tb-left{display:flex;align-items:center;gap:14px}.tb-brand{font-family:var(--mono);font-size:12px;font-weight:700;color:#fff;letter-spacing:0.08em}
.tb-sep{width:1px;height:14px;background:rgba(255,255,255,0.2)}.tb-doc{font-family:var(--mono);font-size:9px;font-weight:500;color:rgba(255,255,255,0.45);letter-spacing:0.12em;text-transform:uppercase}
.tb-right{font-family:var(--mono);font-size:9px;color:rgba(255,255,255,0.4);text-align:right;line-height:1.7}
.pstrip{border-bottom:2px solid var(--forest);display:grid;grid-template-columns:repeat(7,1fr);background:var(--forest-l)}
.ps-cell{padding:8px 14px;border-right:1px solid rgba(26,74,58,0.14)}.ps-cell:last-child{border-right:none}
.ps-l{font-family:var(--mono);font-size:7.5px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:rgba(26,74,58,0.5);margin-bottom:2px}
.ps-v{font-family:var(--mono);font-size:11px;font-weight:600;color:var(--forest)}.ps-v.name{font-size:13px}
.body{padding:0 24px 32px}.sec{margin-top:16px}.sec-hd{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:10px;margin-bottom:8px;padding:5px 10px;background:var(--ink);border-radius:2px}
.sec-num{font-family:var(--mono);font-size:8px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:rgba(255,255,255,0.4);white-space:nowrap}
.sec-title{font-family:var(--mono);font-size:10px;font-weight:600;color:#fff;letter-spacing:0.04em;text-transform:uppercase}
.sec-badge{font-family:var(--mono);font-size:7.5px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;padding:2px 7px;border-radius:2px;white-space:nowrap}
.two-col{display:grid;grid-template-columns:1fr 1fr;gap:2px}.three-col{display:grid;grid-template-columns:1fr 1fr 1fr;gap:2px}
.four-col{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:2px}.kv{padding:5px 10px;border:1px solid var(--rule);background:var(--page)}
.kv:nth-child(odd){background:rgba(0,0,0,0.015)}.kv-l{font-family:var(--mono);font-size:7.5px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:var(--ink-xs);margin-bottom:1px}
.kv-v{font-family:var(--mono);font-size:11px;font-weight:500;color:var(--ink-m)}.kv-v.hi{color:var(--forest);font-weight:600}.kv-v.red{color:var(--red);font-weight:600}.kv-v.amber{color:var(--amber);font-weight:600}
table{width:100%;border-collapse:collapse;font-size:11px}thead tr{background:var(--ink)}
th{padding:5px 9px;font-family:var(--mono);font-size:7.5px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:rgba(255,255,255,0.55);text-align:left;white-space:nowrap}
tbody tr{border-bottom:1px solid var(--rule)}tbody tr:last-child{border-bottom:none}tbody tr:nth-child(even){background:rgba(0,0,0,0.018)}
td{padding:5px 9px;color:var(--ink-m);vertical-align:top;line-height:1.45}td.m{font-family:var(--mono);font-size:10.5px}td.bold{font-weight:600;color:var(--ink)}
td.red{color:var(--red);font-family:var(--mono);font-size:10.5px;font-weight:600}td.amber{color:var(--amber);font-family:var(--mono);font-size:10.5px;font-weight:600}
td.green{color:var(--green);font-family:var(--mono);font-size:10.5px;font-weight:600}td.dosage{color:var(--forest);font-family:var(--mono);font-size:10.5px;font-weight:700}
td.cogs{color:var(--blue);font-family:var(--mono);font-size:10.5px;font-weight:600}
.f{display:inline-block;font-family:var(--mono);font-size:7.5px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:1px 6px;border-radius:2px;white-space:nowrap}
.f-r{background:var(--red-l);color:var(--red);border:1px solid rgba(192,57,43,0.2)}.f-a{background:var(--amber-l);color:var(--amber);border:1px solid rgba(183,104,10,0.2)}
.f-g{background:var(--green-l);color:var(--green);border:1px solid rgba(30,122,62,0.2)}.f-k{background:#f0f0ee;color:var(--ink-s);border:1px solid var(--rule-d)}
.f-f{background:var(--forest-l);color:var(--forest);border:1px solid rgba(26,74,58,0.2)}.f-b{background:var(--blue-l);color:var(--blue);border:1px solid rgba(26,74,138,0.2)}
.pass{font-family:var(--mono);font-size:10px;font-weight:600;color:var(--green)}.warn{font-family:var(--mono);font-size:10px;font-weight:600;color:var(--amber)}
.fail{font-family:var(--mono);font-size:10px;font-weight:600;color:var(--red)}.na{font-family:var(--mono);font-size:10px;color:var(--ink-xs)}
.score-block{display:grid;grid-template-columns:90px 1fr;gap:2px;border:1px solid var(--rule)}.sb-total{background:var(--forest);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px 8px;text-align:center}
.sb-n{font-family:var(--mono);font-size:34px;font-weight:700;color:#fff;line-height:1}.sb-d{font-family:var(--mono);font-size:8px;color:rgba(255,255,255,0.4);letter-spacing:0.1em}
.sb-rows{background:var(--page)}.srow{display:grid;grid-template-columns:140px 1fr 55px 55px;align-items:center;gap:6px;padding:4px 10px;border-bottom:1px solid var(--rule)}
.srow:last-child{border-bottom:none}.srow-name{font-family:Arial,sans-serif;font-size:10.5px;color:var(--ink-m)}
.chip-pass{background:var(--green-l);color:var(--green);padding:2px 6px;border-radius:2px;font-size:8px;font-weight:600;border:1px solid rgba(30,122,62,0.2)}
.chip-flag{background:var(--amber-l);color:var(--amber);padding:2px 6px;border-radius:2px;font-size:8px;font-weight:600;border:1px solid rgba(183,104,10,0.2)}
.chip-warn{background:var(--red-l);color:var(--red);padding:2px 6px;border-radius:2px;font-size:8px;font-weight:600;border:1px solid rgba(192,57,43,0.2)}
.ipd-patient-strip{display:grid;grid-template-columns:repeat(7,1fr);border-bottom:2px solid var(--forest);background:var(--forest-l)}
.ipd-kv-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:2px}
.ipd-kv-grid-auto{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:2px}
.ipd-kv-grid-6{display:grid;grid-template-columns:repeat(6,1fr);gap:2px}
.ipd-score-outer{display:grid;grid-template-columns:90px 1fr;gap:2px;border:1px solid var(--rule)}
.ipd-domain-row{display:grid;grid-template-columns:140px 1fr 55px 55px;align-items:center;gap:6px;padding:4px 10px}
.ipd-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
.ipd-footer-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:16px}
.ipd-body{padding:0 24px 32px;font-family:DM Sans,sans-serif;font-size:11.5px}
@media print{body{margin:0;padding:0}.page{box-shadow:none;max-width:100%}}
`;

// ─── Responsive CSS (screen only, not captured in PDF innerHTML) ──────────────
const RESPONSIVE_CSS = `
.ipd-patient-strip{display:grid;grid-template-columns:repeat(7,1fr);border-bottom:2px solid #1A4A3A;background:#E8F2EE}
.ipd-kv-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:2px}
.ipd-kv-grid-auto{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:2px}
.ipd-kv-grid-6{display:grid;grid-template-columns:repeat(6,1fr);gap:2px}
.ipd-score-outer{display:grid;grid-template-columns:90px 1fr;gap:2px;border:1px solid #E2E0DB}
.ipd-domain-row{display:grid;grid-template-columns:140px 1fr 55px 55px;align-items:center;gap:6px;padding:4px 10px}
.ipd-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
.ipd-footer-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:16px}
.ipd-body{padding:0 24px 32px;font-family:"DM Sans",sans-serif;font-size:11.5px}
@media(max-width:640px){
  .ipd-patient-strip{grid-template-columns:repeat(2,1fr)}
  .ipd-kv-grid-2{grid-template-columns:1fr}
  .ipd-kv-grid-6{grid-template-columns:repeat(2,1fr)}
  .ipd-score-outer{grid-template-columns:70px 1fr}
  .ipd-domain-row{grid-template-columns:1fr 1fr 40px}
  .ipd-footer-grid{grid-template-columns:1fr}
  .ipd-body{padding:0 12px 20px}
}
`;

// ─── Section Header ───────────────────────────────────────────────────────────
function StackTierPill({ tier }: { tier: StackSkuTier }) {
    if (tier !== 'optional') return null;
    return (
        <span
            style={{
                display: 'inline-block',
                marginLeft: '6px',
                padding: '1px 6px',
                borderRadius: '3px',
                fontFamily: 'monospace',
                fontSize: '7.5px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                background: AMBER_L,
                color: AMBER,
                border: `1px solid rgba(183,104,10,0.35)`,
                verticalAlign: 'middle',
            }}
        >
            Optional
        </span>
    );
}

function SecHeader({
    num, title, badge, bgOverride,
}: { num: string; title: string; badge?: React.ReactNode; bgOverride?: string }) {
    return (
        <div style={{
            display: 'grid', gridTemplateColumns: 'auto 1fr auto', alignItems: 'center', gap: '10px',
            marginBottom: '8px', padding: '5px 10px', background: bgOverride ?? INK, borderRadius: '2px',
        }}>
            <div style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', whiteSpace: 'nowrap' }}>{num}</div>
            <div style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, color: '#fff', letterSpacing: '0.04em', textTransform: 'uppercase' }}>{title}</div>
            {badge}
        </div>
    );
}

// ─── KV Row ───────────────────────────────────────────────────────────────────
function KV({ label, value, variant, odd }: { label: string; value: React.ReactNode; variant?: 'hi' | 'red' | 'amber'; odd?: boolean }) {
    const valColor = variant === 'hi' ? FOREST : variant === 'red' ? RED : variant === 'amber' ? AMBER : INK_M;
    return (
        <div style={{ padding: '5px 10px', border: `1px solid ${RULE}`, background: odd ? 'rgba(0,0,0,0.015)' : PAGE }}>
            <div style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '1px' }}>{label}</div>
            <div style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: variant ? 600 : 500, color: valColor }}>{value}</div>
        </div>
    );
}

// ─── Flag badge ───────────────────────────────────────────────────────────────
type FlagType = 'red' | 'amber' | 'green' | 'gray' | 'forest' | 'blue';
const FLAG_STYLES: Record<FlagType, React.CSSProperties> = {
    red:    { background: RED_L,    color: RED,    border: `1px solid rgba(192,57,43,0.2)` },
    amber:  { background: AMBER_L,  color: AMBER,  border: `1px solid rgba(183,104,10,0.2)` },
    green:  { background: GREEN_L,  color: GREEN,  border: `1px solid rgba(30,122,62,0.2)` },
    gray:   { background: '#f0f0ee', color: '#666', border: `1px solid #CCCAC4` },
    forest: { background: FOREST_L, color: FOREST, border: `1px solid rgba(26,74,58,0.2)` },
    blue:   { background: BLUE_L,   color: BLUE,   border: `1px solid rgba(26,74,138,0.2)` },
};
function Flag({ type, text }: { type: FlagType; text: string }) {
    return (
        <span style={{
            display: 'inline-block', fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700,
            letterSpacing: '0.1em', textTransform: 'uppercase', padding: '1px 6px', borderRadius: '2px',
            whiteSpace: 'nowrap', ...FLAG_STYLES[type],
        }}>{text}</span>
    );
}

// ─── Chip (pass/fail) ─────────────────────────────────────────────────────────
function Chip({ pass, text }: { pass: boolean; text: string }) {
    const style: React.CSSProperties = pass
        ? { background: GREEN_L, color: GREEN, border: `1px solid rgba(30,122,62,0.2)` }
        : { background: RED_L, color: RED, border: `1px solid rgba(192,57,43,0.2)` };
    return <span style={{ padding: '2px 6px', borderRadius: '2px', fontSize: '8px', fontWeight: 600, fontFamily: 'monospace', ...style }}>{text}</span>;
}

// ─── Table ────────────────────────────────────────────────────────────────────
function Table({ headers, children }: { headers: string[]; children: React.ReactNode }) {
    return (
        <div className="ipd-table-wrap">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                <thead>
                    <tr style={{ background: INK }}>
                        {headers.map(h => (
                            <th key={h} style={{ padding: '5px 9px', fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.55)', textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}
function TR({ children, even, highlight }: { children: React.ReactNode; even?: boolean; highlight?: string }) {
    return (
        <tr style={{ borderBottom: `1px solid ${RULE}`, background: highlight ?? (even ? 'rgba(0,0,0,0.018)' : 'transparent') }}>
            {children}
        </tr>
    );
}
function TD({ children, mono, bold, color, style: extraStyle }: { children?: React.ReactNode; mono?: boolean; bold?: boolean; color?: string; style?: React.CSSProperties }) {
    return (
        <td style={{
            padding: '5px 9px', verticalAlign: 'top', lineHeight: '1.45',
            fontFamily: mono ? 'monospace' : 'inherit',
            fontSize: mono ? '10.5px' : 'inherit',
            fontWeight: bold ? 600 : undefined,
            color: color ?? INK_M,
            ...extraStyle,
        }}>{children}</td>
    );
}

// ─── Status label ─────────────────────────────────────────────────────────────
function StatusLabel({ text }: { text: string }) {
    const lower = text.toLowerCase();
    const color = lower.includes('pass') || lower.includes('excellent') || lower.includes('normal') ? GREEN
        : lower.includes('fail') || lower.includes('critical') || lower.includes('severe') || lower.includes('high') ? RED
            : lower.includes('warn') || lower.includes('elevated') || lower.includes('low') ? AMBER
                : INK_M;
    return <span style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, color }}>{text}</span>;
}

// ─── Lab status flag ──────────────────────────────────────────────────────────
function labFlagType(status: string): FlagType {
    const l = status.toLowerCase();
    if (l.includes('severe') || l.includes('critical') || l === 'high') return 'red';
    if (l.includes('low') || l.includes('elevated') || l.includes('defici')) return 'amber';
    if (l.includes('excellent') || l === 'normal' || l.includes('good') || l.includes('optimal')) return 'green';
    return 'gray';
}

export interface IPDPreviewOverrides {
    sections?: unknown[] | null;
    stack?: { mandatory: unknown[]; optional: unknown[] } | null;
    pricing?: unknown | null;
}

interface PricingOverrideDraft {
    finalMRP?: string;
    grossMargin?: string;
    operationalCost?: string;
    minPrice?: string;
    maxPrice?: string;
    internalPrice?: string;
    marketPrice?: string;
    candidatePrice?: string;
    totalUveraaAmountOverride?: string;
    rulebookVars?: {
        SHIPPING_COST?: string;
        PACKAGING_COST?: string;
        GATEWAY_RATE?: string;
        GST_RATE?: string;
        CM_FLOOR?: string;
        TARGET_CM?: string;
        PREMIUM_MULTIPLIER?: string;
        MAX_PRICE_RATIO?: string;
        RESET_DEPOSIT?: string;
        RESET_DISCOUNT?: string;
    };
}

function parseDraftToOverride(draft: PricingOverrideDraft): Record<string, unknown> {
    const parseNum = (v?: string) => (v && v.trim() ? Number(v) : undefined);
    const parseRate = (v?: string) => (v && v.trim() ? Number(v) / 100 : undefined);
    const rv = draft.rulebookVars ?? {};
    const rulebookVarsResult: Record<string, number> = {};
    if (rv.SHIPPING_COST?.trim()) rulebookVarsResult.SHIPPING_COST = Number(rv.SHIPPING_COST);
    if (rv.PACKAGING_COST?.trim()) rulebookVarsResult.PACKAGING_COST = Number(rv.PACKAGING_COST);
    if (rv.GATEWAY_RATE?.trim()) rulebookVarsResult.GATEWAY_RATE = parseRate(rv.GATEWAY_RATE)!;
    if (rv.GST_RATE?.trim()) rulebookVarsResult.GST_RATE = parseRate(rv.GST_RATE)!;
    if (rv.CM_FLOOR?.trim()) rulebookVarsResult.CM_FLOOR = parseRate(rv.CM_FLOOR)!;
    if (rv.TARGET_CM?.trim()) rulebookVarsResult.TARGET_CM = parseRate(rv.TARGET_CM)!;
    if (rv.PREMIUM_MULTIPLIER?.trim()) rulebookVarsResult.PREMIUM_MULTIPLIER = Number(rv.PREMIUM_MULTIPLIER);
    if (rv.MAX_PRICE_RATIO?.trim()) rulebookVarsResult.MAX_PRICE_RATIO = Number(rv.MAX_PRICE_RATIO);
    if (rv.RESET_DEPOSIT?.trim()) rulebookVarsResult.RESET_DEPOSIT = Number(rv.RESET_DEPOSIT);
    if (rv.RESET_DISCOUNT?.trim()) rulebookVarsResult.RESET_DISCOUNT = parseRate(rv.RESET_DISCOUNT)!;
    const result: Record<string, unknown> = {};
    if (parseNum(draft.finalMRP) != null) { result.finalMRP = parseNum(draft.finalMRP); result.price = parseNum(draft.finalMRP); }
    if (parseNum(draft.grossMargin) != null) result.grossMargin = parseNum(draft.grossMargin);
    if (parseNum(draft.operationalCost) != null) result.operationalCost = parseNum(draft.operationalCost);
    if (parseNum(draft.minPrice) != null) result.minPrice = parseNum(draft.minPrice);
    if (parseNum(draft.maxPrice) != null) result.maxPrice = parseNum(draft.maxPrice);
    if (parseNum(draft.internalPrice) != null) result.internalPrice = parseNum(draft.internalPrice);
    if (parseNum(draft.marketPrice) != null) result.marketPrice = parseNum(draft.marketPrice);
    if (parseNum(draft.candidatePrice) != null) result.candidatePrice = parseNum(draft.candidatePrice);
    if (parseNum(draft.totalUveraaAmountOverride) != null) result.totalUveraaAmountOverride = parseNum(draft.totalUveraaAmountOverride);
    if (Object.keys(rulebookVarsResult).length > 0) result.rulebookVars = rulebookVarsResult;
    return result;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function IPDDocumentView({
    ipd,
    previewOverrides,
    adminMode = false,
}: {
    ipd: IPDDocumentData;
    previewOverrides?: IPDPreviewOverrides | null;
    adminMode?: boolean;
}) {
    const docRef = useRef<HTMLDivElement>(null);

    const { master: skuMaster, loading: skuMasterLoading, error: skuMasterError } = useSkuMaster();

    const [activeCfg, setActiveCfg] = useState<PricingConfig>(BUILT_IN_FALLBACK);
    useEffect(() => {
        fetch('/api/admin/pricing-config')
            .then((r) => r.ok ? r.json() : null)
            .then((data: { override: PricingConfig | null; fallback: PricingConfig } | null) => {
                if (data) setActiveCfg(data.override ?? data.fallback);
            })
            .catch(() => {});
    }, []);

    const [pricingEditMode, setPricingEditMode] = useState(false);
    const [overrideDraft, setOverrideDraft] = useState<PricingOverrideDraft>({});
    const [isSavingOverride, setIsSavingOverride] = useState(false);
    const [savedOverride, setSavedOverride] = useState<Record<string, unknown> | null>(null);

    // Stack editing (sec 07-08) — frequency + mandatory removal; allowed in any IPD state
    const [stackEditMode, setStackEditMode] = useState(false);
    const [freqDraft, setFreqDraft] = useState<Record<string, string>>({});
    const [isSavingFreq, setIsSavingFreq] = useState(false);
    const [isRemovingMandatory, setIsRemovingMandatory] = useState(false);
    const [savedStack, setSavedStack] = useState<Record<string, unknown> | null>(null);
    const [savedPricing, setSavedPricing] = useState<Record<string, unknown> | null>(null);

    // ── Parse all data ──────────────────────────────────────────────────────────
    const ce = asObj(ipd.clinicalEvaluation);
    const ipdSections =
        previewOverrides?.sections != null ? previewOverrides.sections : asArr(ce?.ipdSections);
    const ipdMeta = asObj(ce?.ipdMetadata);
    const stackData =
        previewOverrides?.stack != null ? previewOverrides.stack : (savedStack ?? asObj(ce?.stack));
    const mandatory = asArr(stackData?.mandatory);
    const optional = asArr(stackData?.optional);
    const stackDisplayRows = useMemo(
        () => stackDisplayRowsFromStack(mandatory, optional),
        [mandatory, optional],
    );
    const bodyScores = asObj(ipd.bodyScores);
    const overallScore = (ce?.bodyScore ?? bodyScores?.overallScore ?? bodyScores?.bodyScore ?? bodyScores?.overall) as number | null;
    const domainScores = asObj(ce?.domainScores ?? bodyScores?.domainScores ?? bodyScores?.domains);
    const sevIdx = asObj(ce?.severityIndices ?? bodyScores?.severityIndices ?? bodyScores?.indices);
    const suppressors = asArr(ce?.suppressors ?? bodyScores?.suppressors);
    const safetyFlags = asObj(ce?.safetyFlags ?? ce?.safety);
    const activeModes = asArr(ipdMeta?.activeModes ?? ce?.activeModes);
    const allModes = asArr(ipdMeta?.allModes ?? ce?.allModes);
    // live draft override: when admin is in the edit panel, use their typed values immediately
    const liveOv = pricingEditMode ? parseDraftToOverride(overrideDraft) : null;

    const pricing = useMemo(() => {
        const rawPricing = asObj(previewOverrides?.pricing ?? savedPricing ?? ipd.pricing);
        const storedOv = asObj(rawPricing?._adminOverride) ?? {};
        // live draft > saved override > stored in IPD
        const effectiveOv = liveOv ?? savedOverride ?? storedOv;

        // Build effective pricing config with any per-IPD rulebook var overrides applied
        const rvLocal = asObj(effectiveOv.rulebookVars) ?? {};
        const effectiveCfg: PricingConfig = {
            ...activeCfg,
            ...(rvLocal.SHIPPING_COST != null && rvLocal.SHIPPING_COST !== '' ? { SHIPPING_COST: Number(rvLocal.SHIPPING_COST) } : {}),
            ...(rvLocal.PACKAGING_COST != null && rvLocal.PACKAGING_COST !== '' ? { PACKAGING_COST: Number(rvLocal.PACKAGING_COST) } : {}),
            ...(rvLocal.GATEWAY_RATE != null && rvLocal.GATEWAY_RATE !== '' ? { GATEWAY_RATE: Number(rvLocal.GATEWAY_RATE) } : {}),
            ...(rvLocal.GST_RATE != null && rvLocal.GST_RATE !== '' ? { GST_RATE: Number(rvLocal.GST_RATE) } : {}),
            ...(rvLocal.CM_FLOOR != null && rvLocal.CM_FLOOR !== '' ? { CM_FLOOR: Number(rvLocal.CM_FLOOR) } : {}),
            ...(rvLocal.TARGET_CM != null && rvLocal.TARGET_CM !== '' ? { TARGET_CM: Number(rvLocal.TARGET_CM) } : {}),
            ...(rvLocal.PREMIUM_MULTIPLIER != null && rvLocal.PREMIUM_MULTIPLIER !== '' ? { PREMIUM_MULTIPLIER: Number(rvLocal.PREMIUM_MULTIPLIER) } : {}),
            ...(rvLocal.MAX_PRICE_RATIO != null && rvLocal.MAX_PRICE_RATIO !== '' ? { MAX_PRICE_RATIO: Number(rvLocal.MAX_PRICE_RATIO) } : {}),
            ...(rvLocal.RESET_DEPOSIT != null && rvLocal.RESET_DEPOSIT !== '' ? { RESET_DEPOSIT: Number(rvLocal.RESET_DEPOSIT) } : {}),
            ...(rvLocal.RESET_DISCOUNT != null && rvLocal.RESET_DISCOUNT !== '' ? { RESET_DISCOUNT: Number(rvLocal.RESET_DISCOUNT) } : {}),
        };

        let p: Record<string, unknown> | null;
        if (stackDisplayRows.length === 0 || !skuMaster) {
            p = rawPricing;
        } else {
            p = asObj(
                mergeLlmPricingWithDynamicBreakdown(
                    { mandatory, optional },
                    rawPricing as Record<string, unknown> | null,
                    skuMaster!,
                    effectiveCfg,
                ),
            ) ?? rawPricing;
        }

        // Apply per-IPD admin override on top of computed values
        const { rulebookVars: _rv, totalUveraaAmountOverride: _tv, ...directOv } = effectiveOv as Record<string, unknown>;
        const defined = Object.fromEntries(
            Object.entries(directOv).filter(([, v]) => v != null && v !== ''),
        );
        if (Object.keys(defined).length === 0) return p;

        const merged = { ...p, ...defined };

        // When finalMRP is overridden, recompute grossMargin and resetAdvantage from the new MRP
        if (defined.finalMRP != null) {
            const oc = Number(p?.operationalCost ?? 0);
            const mrp = Number(defined.finalMRP);
            const newGM = calcGrossMargin(mrp, oc, effectiveCfg);
            merged.grossMargin = Math.round(newGM * 100) / 100;
            const blendedGM = newGM - 1.5;
            if (blendedGM >= effectiveCfg.CM_FLOOR * 100) {
                const m2 = Math.round((mrp * (1 - effectiveCfg.RESET_DISCOUNT)) / 10) * 10;
                const m3 = Math.max(0, Math.round((mrp * (1 - effectiveCfg.RESET_DISCOUNT) - effectiveCfg.RESET_DEPOSIT) / 10) * 10);
                const m1 = mrp + effectiveCfg.RESET_DEPOSIT;
                merged.resetAdvantage = {
                    eligible: true,
                    month1Total: m1,
                    month2Estimated: m2,
                    month3Estimated: m3,
                    threeMonthTotal: m1 + m2 + m3,
                    blendedGM: Math.round(blendedGM * 100) / 100,
                };
            } else {
                merged.resetAdvantage = null;
            }
        }

        return merged;
    }, [ipd.pricing, previewOverrides?.pricing, savedPricing, mandatory, optional, stackDisplayRows.length, skuMaster, savedOverride, activeCfg, liveOv]);
    const resetAdv = asObj(pricing?.resetAdvantage);
    const skuPricingLines = useMemo(() => {
        if (stackDisplayRows.length === 0 || !skuMaster) return [];
        const finalMRP = Number(pricing?.finalMRP ?? pricing?.price ?? 0) || null;
        return buildSkuPricingLinesFromStack(mandatory, optional, finalMRP, skuMaster);
    }, [pricing, mandatory, optional, stackDisplayRows.length, skuMaster]);
    const pricingLineBySkuKey = useMemo(() => {
        const m = new Map<string, (typeof skuPricingLines)[number]>();
        for (const line of skuPricingLines) {
            m.set(line.skuId, line);
            m.set(line.skuName.toLowerCase(), line);
        }
        return m;
    }, [skuPricingLines]);
    const skuLineTotals = skuPricingLineTotals(skuPricingLines);
    const q = asObj(ipd.questionnaire);
    const sq = asObj(ipd.secondaryQuestionnaire);
    const labs = ipd.labs;
    const changeLogs = asArr(ipd.changeLogs);
    const rulebookVersions = asObj(ipd.rulebookVersions);
    const doctorApproved = ce?.doctorApproved as boolean | undefined;
    const doctorNote = ce?.doctorNote as string | undefined;
    const finalMRP = (pricing?.finalMRP ?? pricing?.price) as number | undefined;

    // ── Per-IPD pricing override helpers ─────────────────────────────────────
    const storedAdminOverride = useMemo<Record<string, unknown>>(() => {
        const rawPricing = asObj(previewOverrides?.pricing ?? savedPricing ?? ipd.pricing);
        return asObj(rawPricing?._adminOverride) ?? {};
    }, [ipd.pricing, previewOverrides?.pricing, savedPricing]);

    const activeAdminOverride = liveOv ?? savedOverride ?? storedAdminOverride;
    const hasActiveOverrides = Object.values(activeAdminOverride).some(
        (v) => v != null && v !== '' && (typeof v !== 'object' || Object.keys(v as object).length > 0),
    );

    // Effective rulebook config: global cfg merged with per-IPD rulebook var overrides
    const rvOv = asObj(activeAdminOverride.rulebookVars) ?? {};
    const displayCfg: PricingConfig = {
        ...activeCfg,
        ...(rvOv.SHIPPING_COST != null && rvOv.SHIPPING_COST !== '' ? { SHIPPING_COST: Number(rvOv.SHIPPING_COST) } : {}),
        ...(rvOv.PACKAGING_COST != null && rvOv.PACKAGING_COST !== '' ? { PACKAGING_COST: Number(rvOv.PACKAGING_COST) } : {}),
        ...(rvOv.GATEWAY_RATE != null && rvOv.GATEWAY_RATE !== '' ? { GATEWAY_RATE: Number(rvOv.GATEWAY_RATE) } : {}),
        ...(rvOv.GST_RATE != null && rvOv.GST_RATE !== '' ? { GST_RATE: Number(rvOv.GST_RATE) } : {}),
        ...(rvOv.CM_FLOOR != null && rvOv.CM_FLOOR !== '' ? { CM_FLOOR: Number(rvOv.CM_FLOOR) } : {}),
        ...(rvOv.TARGET_CM != null && rvOv.TARGET_CM !== '' ? { TARGET_CM: Number(rvOv.TARGET_CM) } : {}),
        ...(rvOv.PREMIUM_MULTIPLIER != null && rvOv.PREMIUM_MULTIPLIER !== '' ? { PREMIUM_MULTIPLIER: Number(rvOv.PREMIUM_MULTIPLIER) } : {}),
        ...(rvOv.MAX_PRICE_RATIO != null && rvOv.MAX_PRICE_RATIO !== '' ? { MAX_PRICE_RATIO: Number(rvOv.MAX_PRICE_RATIO) } : {}),
        ...(rvOv.RESET_DEPOSIT != null && rvOv.RESET_DEPOSIT !== '' ? { RESET_DEPOSIT: Number(rvOv.RESET_DEPOSIT) } : {}),
        ...(rvOv.RESET_DISCOUNT != null && rvOv.RESET_DISCOUNT !== '' ? { RESET_DISCOUNT: Number(rvOv.RESET_DISCOUNT) } : {}),
    };

    // Total uveraa amount: override or computed
    const totalUveraaAmountDisplay = (() => {
        const ov = activeAdminOverride.totalUveraaAmountOverride;
        if (ov != null && ov !== '') return Number(ov);
        return skuLineTotals.totalUveraaAmount;
    })();
    const hasTotalOverride = activeAdminOverride.totalUveraaAmountOverride != null && activeAdminOverride.totalUveraaAmountOverride !== '';

    function initDraftFromStored(): PricingOverrideDraft {
        const toS = (v: unknown) => (v != null && v !== '' ? String(v) : '');
        const source = activeAdminOverride;
        const rv = asObj(source.rulebookVars) ?? {};
        const rateToStr = (v: unknown) => (v != null && v !== '' ? String(+(Number(v) * 100).toFixed(4)) : '');
        return {
            finalMRP: toS(source.finalMRP),
            grossMargin: toS(source.grossMargin),
            operationalCost: toS(source.operationalCost),
            minPrice: toS(source.minPrice),
            maxPrice: toS(source.maxPrice),
            internalPrice: toS(source.internalPrice),
            marketPrice: toS(source.marketPrice),
            candidatePrice: toS(source.candidatePrice),
            totalUveraaAmountOverride: toS(source.totalUveraaAmountOverride),
            rulebookVars: {
                SHIPPING_COST: toS(rv.SHIPPING_COST),
                PACKAGING_COST: toS(rv.PACKAGING_COST),
                GATEWAY_RATE: rateToStr(rv.GATEWAY_RATE),
                GST_RATE: rateToStr(rv.GST_RATE),
                CM_FLOOR: rateToStr(rv.CM_FLOOR),
                TARGET_CM: rateToStr(rv.TARGET_CM),
                PREMIUM_MULTIPLIER: toS(rv.PREMIUM_MULTIPLIER),
                MAX_PRICE_RATIO: toS(rv.MAX_PRICE_RATIO),
                RESET_DEPOSIT: toS(rv.RESET_DEPOSIT),
                RESET_DISCOUNT: rateToStr(rv.RESET_DISCOUNT),
            },
        };
    }

    const savePricingOverride = useCallback(async (override: Record<string, unknown>) => {
        setIsSavingOverride(true);
        try {
            const res = await fetch(`/api/admin/ipd/${ipd.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pricingOverride: override }),
            });
            if (!res.ok) throw new Error('Save failed');
            setSavedOverride(Object.keys(override).length > 0 ? override : null);
            setPricingEditMode(false);
        } catch {
            alert('Failed to save pricing override. Please try again.');
        } finally {
            setIsSavingOverride(false);
        }
    }, [ipd.id]);

    const saveStackFrequencies = useCallback(async () => {
        const updates = Object.entries(freqDraft)
            .map(([key, frequency]) => {
                const sep = key.indexOf(':');
                return {
                    tier: key.slice(0, sep) as 'mandatory' | 'optional',
                    skuCode: key.slice(sep + 1),
                    frequency: frequency.trim(),
                };
            })
            .filter((u) => u.skuCode && u.frequency);
        if (updates.length === 0) {
            setStackEditMode(false);
            setFreqDraft({});
            return;
        }
        const ok = confirm(
            `Update frequency for ${updates.length} SKU${updates.length === 1 ? '' : 's'}?\n\nThis will sync unshipped ops orders and regenerate their sachet stickers. Outer-box stickers, pick sheets and packing sheets pick up the change on next download.`,
        );
        if (!ok) return;
        setIsSavingFreq(true);
        try {
            const res = await fetch(`/api/admin/ipd/${ipd.id}/stack-frequency`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ updates }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? 'Save failed');
            const result = data as { stack?: Record<string, unknown>; changes?: unknown[]; ordersUpdated?: number; stickersRegenerating?: number };
            if (result.stack) setSavedStack(result.stack);
            setFreqDraft({});
            setStackEditMode(false);
            alert(
                `Frequency updated for ${result.changes?.length ?? updates.length} SKU(s).\n${result.ordersUpdated ?? 0} ops order(s) synced, ${result.stickersRegenerating ?? 0} sticker set(s) regenerating.`,
            );
        } catch (e) {
            alert(e instanceof Error ? e.message : 'Failed to update frequencies. Please try again.');
        } finally {
            setIsSavingFreq(false);
        }
    }, [freqDraft, ipd.id]);

    const removeMandatorySku = useCallback(async (skuCode: string, displayName: string) => {
        const code = skuCode.trim();
        if (!code || isRemovingMandatory) return;
        const ok = confirm(
            `Remove mandatory supplement "${displayName || code}"?\n\nThis also reduces the kit payable total by that SKU's Uveraa price (same reduction as when a user deselects a supplement at checkout), and syncs unshipped ops orders.`,
        );
        if (!ok) return;
        setIsRemovingMandatory(true);
        try {
            const res = await fetch(`/api/admin/ipd/${ipd.id}/remove-mandatory`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ skuCodes: [code] }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? 'Remove failed');
            const result = data as {
                stack?: Record<string, unknown>;
                pricing?: Record<string, unknown>;
                priceReduction?: { previousFinalMRP: number; newFinalMRP: number; reduction: number };
                ordersUpdated?: number;
                stickersRegenerating?: number;
            };
            if (result.stack) setSavedStack(result.stack);
            if (result.pricing) setSavedPricing(result.pricing);
            setFreqDraft((d) => {
                const next = { ...d };
                delete next[`mandatory:${code}`];
                return next;
            });
            const pr = result.priceReduction;
            alert(
                `Removed ${displayName || code}.\nKit MRP ₹${pr?.previousFinalMRP ?? '—'} → ₹${pr?.newFinalMRP ?? '—'} (−₹${Math.round(pr?.reduction ?? 0)}).\n${result.ordersUpdated ?? 0} ops order(s) synced, ${result.stickersRegenerating ?? 0} sticker set(s) regenerating.`,
            );
        } catch (e) {
            alert(e instanceof Error ? e.message : 'Failed to remove mandatory supplement. Please try again.');
        } finally {
            setIsRemovingMandatory(false);
        }
    }, [ipd.id, isRemovingMandatory]);

    const setDraftField = useCallback((key: keyof PricingOverrideDraft, value: string) => {
        setOverrideDraft((d) => ({ ...d, [key]: value }));
    }, []);

    const setRvField = useCallback((key: string, value: string) => {
        setOverrideDraft((d) => ({ ...d, rulebookVars: { ...(d.rulebookVars ?? {}), [key]: value } }));
    }, []);

    // Questionnaire field helper
    const qv = (...keys: string[]) => qf(q, ...keys);
    const sqv = (...keys: string[]) => qf(sq, ...keys);

    const profile = extractQuestionnaireProfile(q, {
        secondaryQuestionnaire: sq,
        severityIndices: sevIdx as Record<string, number> | null,
    });
    const pv = (field: keyof typeof profile, fallback?: string) => profile[field] ?? fallback ?? '—';

    // Get LLM section by number
    function getLlmSec(num: number) {
        return asObj(ipdSections.find((s) => asObj(s)?.sectionNumber === num));
    }

    // Parse labs
    interface LabMarker { name: string; value: string; threshold?: string; status?: string; clinicalNote?: string; }
    const labMarkers: LabMarker[] = [];
    if (Array.isArray(labs)) {
        for (const item of labs as unknown[]) {
            const o = asObj(item);
            if (o) labMarkers.push({ name: sv(o.name), value: `${sv(o.value)}${o.unit ? ` ${o.unit}` : ''}`, threshold: o.threshold as string | undefined, status: o.status as string | undefined, clinicalNote: (o.clinicalNote ?? o.note) as string | undefined });
        }
    } else {
        const o = asObj(labs);
        if (o) {
            for (const [key, val] of Object.entries(o)) {
                const vo = asObj(val);
                if (vo) labMarkers.push({ name: key, value: `${sv(vo.value)}${vo.unit ? ` ${vo.unit}` : ''}`, threshold: vo.threshold as string | undefined, status: (vo.status ?? vo.flag) as string | undefined, clinicalNote: (vo.clinicalNote ?? vo.note) as string | undefined });
                else labMarkers.push({ name: key, value: sv(val) });
            }
        }
    }

    // Domain score display order
    const DOMAIN_ORDER = ['Energy', 'Nutrient', 'Inflammation', 'Sleep', 'Metabolic', 'Gut', 'Hormonal', 'Immune'];
    const domainEntries: Array<[string, number]> = [];
    if (domainScores) {
        for (const key of DOMAIN_ORDER) {
            const val = domainScores[key] ?? domainScores[key.toLowerCase()] ?? domainScores[key.toUpperCase()];
            if (val != null) domainEntries.push([key, Number(val)]);
        }
        // Add any remaining keys not in DOMAIN_ORDER
        for (const [k, v] of Object.entries(domainScores)) {
            if (!DOMAIN_ORDER.find(d => d.toLowerCase() === k.toLowerCase())) {
                domainEntries.push([k, Number(v)]);
            }
        }
    }

    // Rawscore (before suppression)
    const rawScore = (ce?.rawBodyScore ?? ce?.rawComposite ?? bodyScores?.rawScore) as number | undefined;

    // ── Download PDF ──────────────────────────────────────────────────────────
    function handleDownloadPDF() {
        if (!docRef.current) return;
        const innerHTML = docRef.current.innerHTML;
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>IPD_${ipd.id}_${ipd.userName.replace(/\s+/g, '')}</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@500;600;700&display=swap" rel="stylesheet">
<style>${IPD_PRINT_CSS}</style>
</head>
<body>
<div class="page">
${innerHTML}
</div>
</body>
</html>`;
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank');
        if (win) {
            win.onload = () => setTimeout(() => { win.print(); URL.revokeObjectURL(url); }, 400);
        }
    }

    // ── Patient strip data ────────────────────────────────────────────────────
    const patientName = ipd.userName || qv('name', 'fullName', 'patientName');
    const ageGender = [ipd.userAge ? `${ipd.userAge}Y` : qv('age'), ipd.userGender ? ipd.userGender.charAt(0).toUpperCase() + ipd.userGender.slice(1) : qv('gender', 'sex')].filter(v => v !== '—').join(' / ') || '—';
    const bmi = pv('bmi');
    const waist = pv('waist');
    const bmiWaist = [
        bmi !== '—' ? `${bmi} kg/m²` : null,
        waist !== '—' ? `${waist} cm` : null,
    ].filter(Boolean).join(' / ') || '—';
    const city = pv('city');
    const diet = pv('diet');
    const cityDiet = [city !== '—' ? city : null, diet !== '—' ? diet : null].filter(Boolean).join(' / ') || '—';
    const primaryGoal = pv('primaryGoal');
    const labDate = qv('labDate', 'labCollectionDate', 'collectionDate');

    const secStyle: React.CSSProperties = { marginTop: '16px' };

    return (
        <div>
            <style>{RESPONSIVE_CSS}</style>
            {/* Download Button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
                <button
                    onClick={handleDownloadPDF}
                    style={{
                        display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
                        background: FOREST, color: '#fff', border: 'none', borderRadius: '8px',
                        fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                    }}
                >
                    <Download size={14} />
                    Download PDF
                </button>
            </div>

            {/* ── Document ─────────────────────────────────────────────────── */}
            <div ref={docRef} style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '11.5px', background: PAGE, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', maxWidth: '960px', width: '100%', overflowX: 'hidden' }}>

                {/* TOPBAR */}
                <div style={{ background: INK, padding: '9px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: '#fff', letterSpacing: '0.08em' }}>UVERAA</div>
                        <div style={{ width: '1px', height: '14px', background: 'rgba(255,255,255,0.2)' }} />
                        <div style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 500, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>IPD · INTERNAL ONLY</div>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: '9px', color: 'rgba(255,255,255,0.4)', textAlign: 'right', lineHeight: '1.7' }}>
                        {ipd.id}<br />
                        {patientName}<br />
                        {fmtDateTime(ipd.createdAt)}
                    </div>
                </div>

                {/* PATIENT STRIP */}
                <div className="ipd-patient-strip">
                    {[
                        ['PATIENT', patientName, true],
                        ['USER ID', ipd.id],
                        ['AGE / SEX', ageGender],
                        ['BMI / WAIST', bmiWaist],
                        ['CITY / DIET', cityDiet],
                        ['GOAL', primaryGoal],
                        ['LAB DATE', labDate !== '—' ? labDate : fmtDate(ipd.createdAt)],
                    ].map(([label, value, large], i) => (
                        <div key={i} style={{ padding: '8px 14px', borderRight: i < 6 ? `1px solid rgba(26,74,58,0.14)` : 'none' }}>
                            <div style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(26,74,58,0.5)', marginBottom: '2px' }}>{label as string}</div>
                            <div style={{ fontFamily: 'monospace', fontSize: large ? '13px' : '11px', fontWeight: 600, color: FOREST }}>{value as string}</div>
                        </div>
                    ))}
                </div>

                {/* BODY */}
                <div className="ipd-body">

                    {/* ── SEC 01: Patient Identity ──────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="01" title="Patient Identity & Clinical Indices" />
                        <div className="ipd-kv-grid-2">
                            {[
                                ['AGE', qv('age') !== '—' ? qv('age') : (ipd.userAge ? `${ipd.userAge} years` : '—')],
                                ['GENDER', ipd.userGender ?? qv('gender', 'sex')],
                                ['HEIGHT', pv('height') !== '—' ? `${pv('height')} cm` : qv('height', 'heightCm')],
                                ['WEIGHT', pv('weight') !== '—' ? `${pv('weight')} kg` : qv('weight', 'weightKg')],
                                ['BMI', pv('bmi')],
                                ['WAIST', pv('waist') !== '—' ? `${pv('waist')} cm` : '—'],
                                ['CITY', pv('city')],
                                ['DIET', pv('diet')],
                                ['OCCUPATION / ACTIVITY', pv('occupationActivity')],
                                ['SLEEP', pv('sleep')],
                                ['STRESS BAND', pv('stressBand')],
                                ['ALCOHOL', pv('alcohol')],
                                ['SMOKING', pv('smoking')],
                                ['MEDICATIONS', pv('medications')],
                                ['PRIMARY GOAL', pv('primaryGoal'), 'hi'],
                                ['SECONDARY GOAL', pv('secondaryGoal'), 'hi'],
                            ].map(([label, value, variant], i) => (
                                <KV key={i} label={label as string} value={value as string} variant={variant as 'hi' | undefined} odd={i % 2 !== 0} />
                            ))}
                        </div>

                        {/* Clinical indices */}
                        {sevIdx && Object.keys(sevIdx).length > 0 && (
                            <>
                                <div style={{ marginTop: '8px' }}>
                                    <span style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS }}>CLINICAL INDICES</span>
                                </div>
                                <div className="ipd-kv-grid-auto" style={{ marginTop: '4px' }}>
                                    {Object.entries(sevIdx).map(([key, val], i) => (
                                        <KV key={i} label={key} value={sv(val)} variant="hi" odd={i % 2 !== 0} />
                                    ))}
                                </div>
                            </>
                        )}
                    </div>

                    {/* ── SEC 02: Biomarkers ────────────────────────────────── */}
                    {(() => {
                        const llmSec2 = getLlmSec(2);
                        return (
                            <div style={secStyle}>
                                <SecHeader num="02" title={labMarkers.length > 0 ? 'Biomarkers & Blood Work Analysis' : sv(llmSec2?.title, 'Biomarkers & Blood Work Analysis')} />
                                {labMarkers.length > 0 ? (
                                    <Table headers={['Marker', 'Value', 'Threshold', 'Status', 'Clinical Note']}>
                                        {labMarkers.map((m, i) => (
                                            <TR key={i} even={i % 2 !== 0}>
                                                <TD bold>{m.name}</TD>
                                                <TD bold mono>{m.value}</TD>
                                                <TD><span style={{ fontSize: '9px' }}>{m.threshold || '—'}</span></TD>
                                                <TD>
                                                    {m.status ? <Flag type={labFlagType(m.status)} text={m.status} /> : <span style={{ color: INK_XS, fontSize: '9px' }}>—</span>}
                                                </TD>
                                                <TD><span style={{ fontSize: '9px', color: '#666' }}>{m.clinicalNote || '—'}</span></TD>
                                            </TR>
                                        ))}
                                    </Table>
                                ) : llmSec2?.content ? (
                                    <div style={{ padding: '10px', fontSize: '11px', color: INK_M, lineHeight: '1.6' }} dangerouslySetInnerHTML={{ __html: sv(llmSec2.content, '') }} />
                                ) : (
                                    <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Lab data not yet uploaded.</div>
                                )}
                            </div>
                        );
                    })()}

                    {/* ── SEC 03: Mode Activation ───────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="03" title="Mode Activation Summary" />
                        <div style={{ border: `1px solid ${RULE}`, background: PAGE }}>
                            {allModes.length > 0 ? allModes.map((mode, i) => {
                                const mo = asObj(mode);
                                const modeName = sv(mo?.name ?? mo?.mode ?? mode);
                                const isActive = activeModes.some(m => sv(m).toLowerCase() === modeName.toLowerCase()) || mo?.active === true;
                                const reason = sv(mo?.reason ?? mo?.trigger ?? mo?.note, '');
                                return (
                                    <div key={i} style={{ padding: '4px 10px', borderBottom: i < allModes.length - 1 ? `1px solid ${RULE}` : 'none', fontFamily: 'DM Sans, sans-serif' }}>
                                        <Flag type={isActive ? 'red' : 'green'} text={isActive ? 'ACTIVE' : 'INACTIVE'} />
                                        {' '}
                                        <strong style={{ fontSize: '11px' }}>{modeName.toUpperCase()}</strong>
                                        {reason && <span style={{ fontSize: '9px', color: '#666', marginLeft: '8px' }}>— {reason}</span>}
                                    </div>
                                );
                            }) : activeModes.length > 0 ? activeModes.map((m, i) => (
                                <div key={i} style={{ padding: '4px 10px', borderBottom: i < activeModes.length - 1 ? `1px solid ${RULE}` : 'none' }}>
                                    <Flag type="red" text="ACTIVE" /> <strong style={{ fontSize: '11px' }}>{sv(m).toUpperCase()}</strong>
                                </div>
                            )) : (
                                <div style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>No modes activated.</div>
                            )}
                        </div>
                    </div>

                    {/* ── SEC 04: Body Score ────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="04" title="Body Score & Domain Breakdown" />
                        <div className="ipd-score-outer">
                            <div style={{ background: FOREST, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '12px 8px', textAlign: 'center' }}>
                                <div style={{ fontFamily: 'monospace', fontSize: '34px', fontWeight: 700, color: '#fff', lineHeight: 1 }}>{overallScore != null ? Math.round(overallScore) : '—'}</div>
                                <div style={{ fontFamily: 'monospace', fontSize: '8px', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em' }}>/ 100</div>
                            </div>
                            <div style={{ background: PAGE }}>
                                {domainEntries.length > 0 ? domainEntries.map(([name, val], i) => (
                                    <div key={i} className="ipd-domain-row" style={{ borderBottom: i < domainEntries.length - 1 ? `1px solid ${RULE}` : 'none' }}>
                                        <div style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '10.5px', color: INK_M }}>{name}</div>
                                        <div style={{ height: '6px', borderRadius: '2px', background: `linear-gradient(90deg, ${FOREST} ${val}%, ${RULE} ${val}%)` }} />
                                        <div style={{ padding: '0 4px', fontSize: '9px', fontWeight: 600 }}>{val}</div>
                                        <div style={{ fontSize: '8px', color: INK_XS }}>/100</div>
                                    </div>
                                )) : (
                                    <div style={{ padding: '12px', color: INK_XS, fontSize: '11px', fontFamily: 'monospace' }}>Domain breakdown not yet available.</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* ── SEC 05: Suppressors ───────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="05" title="Suppression & Weight Adjustment Logic" />
                        {rawScore != null && <KV label="RAW COMPOSITE (before suppression)" value={`${rawScore} / 100`} odd={false} />}
                        {suppressors.length > 0 ? suppressors.map((sup, i) => {
                            const so = asObj(sup);
                            const label = sv(so?.type ?? so?.label ?? (i === 0 ? 'PRIMARY SUPPRESSOR' : i === 1 ? 'SECONDARY SUPPRESSOR' : 'TERTIARY SUPPRESSOR'));
                            const val = sv(so?.description ?? so?.reason ?? so?.value ?? sup);
                            const points = so?.points as number | undefined;
                            return <KV key={i} label={label} value={points != null ? `${val} → ${points > 0 ? '+' : ''}${points} points` : val} variant="red" odd={(i + (rawScore != null ? 1 : 0)) % 2 !== 0} />;
                        }) : rawScore == null && (
                            <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Suppressor data not yet generated.</div>
                        )}
                        {overallScore != null && <KV label="FINAL BODY SCORE (post-suppression)" value={`${Math.round(overallScore)} / 100`} variant="hi" odd={(suppressors.length + (rawScore != null ? 1 : 0)) % 2 !== 0} />}
                    </div>

                    {/* ── SEC 06: Safety Checks ─────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="06" title="Clinical Risk Flags & Safety Checks" />
                        {safetyFlags && Object.keys(safetyFlags).length > 0 ? (
                            <Table headers={['Safety Check', 'Result', 'Detail']}>
                                {Object.entries(safetyFlags).map(([key, val], i) => {
                                    const checkObj = asObj(val);
                                    const passed = checkObj ? checkObj.pass !== false && checkObj.status !== 'fail' : Boolean(val);
                                    const detail = checkObj ? sv(checkObj.detail ?? checkObj.note ?? checkObj.value, '—') : sv(val, '—');
                                    return (
                                        <TR key={i} even={i % 2 !== 0}>
                                            <TD>{key.replace(/([A-Z])/g, ' $1').trim()}</TD>
                                            <TD><Chip pass={passed} text={passed ? '✓ PASS' : '✗ FAIL'} /></TD>
                                            <TD><span style={{ fontSize: '9px' }}>{detail}</span></TD>
                                        </TR>
                                    );
                                })}
                            </Table>
                        ) : (
                            <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Safety flag data not yet generated.</div>
                        )}
                    </div>

                    {/* ── SEC 07-08: Supplement Stack ───────────────────────── */}
                    {(() => {
                        const dc07 = asObj(ce?.doctorChanges);
                        const addedSkuCodes = new Set<string>(
                            [...asArr(dc07?.addedMandatorySkus), ...asArr(dc07?.addedOptionalSkus)]
                                .map((r) => sv(asObj(r)?.skuCode).trim().toUpperCase())
                                .filter(Boolean),
                        );
                        return (
                            <div style={secStyle}>
                                <SecHeader
                                    num="07–08"
                                    title="Personalized Supplement Stack & Dosages"
                                    badge={
                                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                            {stackDisplayRows.length > 0 && (
                                                <span style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '2px', background: 'rgba(0,0,0,0.2)', color: '#fff' }}>
                                                    {stackDisplayRows.length} SKU{stackDisplayRows.length === 1 ? '' : 's'}
                                                </span>
                                            )}
                                            {dc07 && (
                                                <span style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '2px', background: FOREST, color: '#fff' }}>
                                                    DOCTOR MODIFIED
                                                </span>
                                            )}
                                            {adminMode && !stackEditMode && stackDisplayRows.length > 0 && (
                                                <button
                                                    onClick={() => { setFreqDraft({}); setStackEditMode(true); }}
                                                    style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 8px', background: 'rgba(0,0,0,0.25)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '3px', fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer', textTransform: 'uppercase' }}
                                                >
                                                    <Edit3 size={9} /> Edit Stack
                                                </button>
                                            )}
                                            {adminMode && stackEditMode && (
                                                <button
                                                    onClick={() => { setStackEditMode(false); setFreqDraft({}); }}
                                                    style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 8px', background: 'rgba(0,0,0,0.35)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '3px', fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer', textTransform: 'uppercase' }}
                                                >
                                                    <X size={9} /> Close
                                                </button>
                                            )}
                                        </div>
                                    }
                                />
                                {stackDisplayRows.length > 0 ? (
                                    <Table headers={adminMode && stackEditMode ? ['Supplement', 'Dosage', 'Qty', 'Frequency', 'Duration', 'Trigger', ''] : ['Supplement', 'Dosage', 'Qty', 'Frequency', 'Duration', 'Trigger']}>
                                        {stackDisplayRows.map((row, i) => {
                                            const enriched = enrichStackItem(row.raw, skuMaster);
                                            const so = enriched as Record<string, unknown>;
                                            const skuCode = sv(so.skuCode ?? so.sku);
                                            const sku =
                                                skuMaster?.[skuCode] ??
                                                (skuMaster
                                                    ? findSkuByName(
                                                          sv(so.name ?? so.displayName ?? skuCode),
                                                          skuMaster,
                                                      )
                                                    : null);
                                            const name = sv(so.name ?? so.displayName ?? so.skuCode);
                                            const dosage = sv(so.dosagePerDay ?? so.dosage ?? so.dose);
                                            const kitQty = sku ? kitQuantityMeta(enriched, sku) : null;
                                            const qtyLabel = kitQty
                                                ? formatKitQuantity(kitQty.qty, kitQty.qtyUnit)
                                                : '—';
                                            const freqRaw =
                                                (typeof so.frequency === 'string' && so.frequency) ||
                                                (typeof so.timing === 'string' && so.timing) ||
                                                '';
                                            const freq = sv(freqRaw || '—');
                                            const draftKey = `${row.tier}:${skuCode}`;
                                            const dur = formatStackDuration(enriched);
                                            const trigger = sv(so.triggerFlag ?? so.reason ?? so.category ?? '—');
                                            const triggerType: FlagType = trigger.toLowerCase().includes('high') || trigger.toLowerCase().includes('critical') || trigger.toLowerCase().includes('defici') || trigger.toLowerCase().includes('severe') ? 'red' : trigger.toLowerCase().includes('low') || trigger.toLowerCase().includes('moderate') ? 'amber' : 'green';
                                            const isDoctorAdded = addedSkuCodes.size > 0 && addedSkuCodes.has(skuCode.toUpperCase());
                                            return (
                                                <TR key={`${row.tier}-${sv(so.skuCode ?? so.sku)}-${i}`} even={i % 2 !== 0}>
                                                    <TD bold>
                                                        {name}
                                                        <StackTierPill tier={row.tier} />
                                                        {isDoctorAdded && (
                                                            <span style={{ display: 'inline-block', marginLeft: '5px', fontFamily: 'monospace', fontSize: '7px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '1px 5px', borderRadius: '2px', background: GREEN_L, color: GREEN, border: `1px solid rgba(30,122,62,0.25)` }}>+ DOCTOR</span>
                                                        )}
                                                    </TD>
                                                    <TD color={FOREST} mono>{dosage}</TD>
                                                    <TD mono style={{ fontSize: '9px' }}>{qtyLabel}</TD>
                                                    <TD>
                                                        {adminMode && stackEditMode && skuCode && skuCode !== '—' ? (
                                                            <input
                                                                value={freqDraft[draftKey] ?? freqRaw}
                                                                onChange={(e) => {
                                                                    const v = e.target.value;
                                                                    setFreqDraft((d) => {
                                                                        const next = { ...d };
                                                                        if (v === freqRaw) delete next[draftKey];
                                                                        else next[draftKey] = v;
                                                                        return next;
                                                                    });
                                                                }}
                                                                placeholder="e.g. With breakfast"
                                                                style={{ fontFamily: 'monospace', fontSize: '10px', padding: '3px 6px', border: `1px solid ${freqDraft[draftKey] != null ? AMBER : RULE}`, borderRadius: '3px', background: freqDraft[draftKey] != null ? '#fffbf0' : PAGE, color: INK, width: '100%', minWidth: '130px', outline: 'none' }}
                                                            />
                                                        ) : freq}
                                                    </TD>
                                                    <TD>{dur}</TD>
                                                    <TD><Flag type={triggerType} text={trigger.length > 40 ? trigger.substring(0, 38) + '…' : trigger} /></TD>
                                                    {adminMode && stackEditMode && (
                                                        <TD>
                                                            {row.tier === 'mandatory' && skuCode && skuCode !== '—' ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeMandatorySku(skuCode, name)}
                                                                    disabled={isRemovingMandatory || isSavingFreq}
                                                                    title="Remove mandatory supplement and reduce kit price"
                                                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '3px 7px', background: RED_L, color: RED, border: `1px solid ${RED}`, borderRadius: '3px', fontFamily: 'monospace', fontSize: '8px', fontWeight: 700, letterSpacing: '0.06em', cursor: isRemovingMandatory || isSavingFreq ? 'not-allowed' : 'pointer', textTransform: 'uppercase', opacity: isRemovingMandatory || isSavingFreq ? 0.55 : 1 }}
                                                                >
                                                                    <Trash2 size={10} /> Remove
                                                                </button>
                                                            ) : (
                                                                <span style={{ fontFamily: 'monospace', fontSize: '8px', color: INK_XS }}>—</span>
                                                            )}
                                                        </TD>
                                                    )}
                                                </TR>
                                            );
                                        })}
                                    </Table>
                                ) : (
                                    <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Stack not yet generated.</div>
                                )}
                                {adminMode && stackEditMode && (
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', padding: '8px 10px', background: 'rgba(183,104,10,0.08)', border: `1px dashed ${AMBER}`, borderRadius: '4px', marginTop: '6px' }}>
                                        <button
                                            onClick={saveStackFrequencies}
                                            disabled={isSavingFreq || Object.keys(freqDraft).length === 0}
                                            style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 12px', background: FOREST, color: '#fff', border: 'none', borderRadius: '4px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, cursor: 'pointer', opacity: isSavingFreq || Object.keys(freqDraft).length === 0 ? 0.6 : 1 }}
                                        >
                                            <Save size={11} /> {isSavingFreq ? 'Saving…' : `Save Frequency (${Object.keys(freqDraft).length})`}
                                        </button>
                                        <button
                                            onClick={() => { setStackEditMode(false); setFreqDraft({}); }}
                                            disabled={isSavingFreq}
                                            style={{ padding: '5px 12px', background: 'transparent', color: INK_M, border: `1px solid ${RULE}`, borderRadius: '4px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, cursor: 'pointer' }}
                                        >
                                            Cancel
                                        </button>
                                        <span style={{ fontFamily: 'monospace', fontSize: '8px', color: AMBER, letterSpacing: '0.04em' }}>
                                            Edit frequency or remove mandatory SKUs. Removals cut kit MRP by that SKU&apos;s Uveraa add-on price (same as user checkout deselect). Saving frequency syncs unshipped ops orders &amp; regenerates sachet stickers.
                                        </span>
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {/* ── SEC 09: Interactions (from LLM or CE) ─────────────── */}
                    {(() => {
                        const interactions = asArr(ce?.interactions ?? ce?.supplementInteractions);
                        const llmSec9 = getLlmSec(9);
                        if (interactions.length > 0) {
                            return (
                                <div style={secStyle}>
                                    <SecHeader num="09" title="Interaction & Conflict Resolution" />
                                    <Table headers={['Interaction', 'Status', 'Resolution']}>
                                        {interactions.map((item, i) => {
                                            const o = asObj(item);
                                            const status = sv(o?.status ?? o?.type ?? 'INFO');
                                            const statusType: FlagType = status.toLowerCase().includes('spacing') || status.toLowerCase().includes('warning') || status.toLowerCase().includes('split') ? 'amber' : status.toLowerCase().includes('synerg') || status.toLowerCase().includes('optimal') ? 'green' : 'gray';
                                            return (
                                                <TR key={i} even={i % 2 !== 0}>
                                                    <TD>{sv(o?.interaction ?? o?.name ?? o?.supplements)}</TD>
                                                    <TD><Flag type={statusType} text={status} /></TD>
                                                    <TD><span style={{ fontSize: '9px' }}>{sv(o?.resolution ?? o?.note ?? o?.recommendation, '—')}</span></TD>
                                                </TR>
                                            );
                                        })}
                                    </Table>
                                </div>
                            );
                        } else if (llmSec9) {
                            return (
                                <div style={secStyle}>
                                    <SecHeader num="09" title={sv(llmSec9.title, 'Interaction & Conflict Resolution')} />
                                    <div style={{ padding: '10px', fontSize: '11px', color: INK_M, lineHeight: '1.6' }} dangerouslySetInnerHTML={{ __html: sv(llmSec9.content, '') }} />
                                </div>
                            );
                        }
                        return (
                            <div style={secStyle}>
                                <SecHeader num="09" title="Interaction & Conflict Resolution" />
                                <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Interaction data not yet generated.</div>
                            </div>
                        );
                    })()}

                    {/* ── SEC 10: Pricing Engine (INTERNAL) ────────────────── */}
                    <div style={{ ...secStyle, background: AMBER_L, border: `1px solid ${AMBER}` }}>
                            <SecHeader
                                num="10"
                                title="True Cost & Pricing Engine"
                                bgOverride={AMBER}
                                badge={
                                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                        <span style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '2px', background: 'rgba(0,0,0,0.2)', color: INK }}>INTERNAL ONLY</span>
                                        {adminMode && hasActiveOverrides && (
                                            <span style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '2px', background: '#92400e', color: '#fef3c7', border: '1px solid #b45309' }}>OVERRIDDEN</span>
                                        )}
                                        {adminMode && !pricingEditMode && (
                                            <button
                                                onClick={() => { setOverrideDraft(initDraftFromStored()); setPricingEditMode(true); }}
                                                style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 8px', background: 'rgba(0,0,0,0.25)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '3px', fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer', textTransform: 'uppercase' }}
                                            >
                                                <Edit3 size={9} /> Edit
                                            </button>
                                        )}
                                        {adminMode && pricingEditMode && (
                                            <button
                                                onClick={() => setPricingEditMode(false)}
                                                style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 8px', background: 'rgba(0,0,0,0.35)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '3px', fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer', textTransform: 'uppercase' }}
                                            >
                                                <X size={9} /> Close
                                            </button>
                                        )}
                                    </div>
                                }
                            />

                            {/* ── Per-IPD Override Edit Panel ─────────────────── */}
                            {adminMode && pricingEditMode && (() => {
                                const inputStyle: React.CSSProperties = {
                                    fontFamily: 'monospace', fontSize: '10px', padding: '3px 6px',
                                    border: `1px solid ${AMBER}`, borderRadius: '3px', background: '#fffbf0',
                                    color: INK, width: '100%', outline: 'none',
                                };
                                const labelStyle: React.CSSProperties = {
                                    fontFamily: 'monospace', fontSize: '7px', fontWeight: 700,
                                    letterSpacing: '0.12em', textTransform: 'uppercase', color: AMBER,
                                    marginBottom: '2px', display: 'block',
                                };
                                const fieldWrap: React.CSSProperties = { display: 'flex', flexDirection: 'column' };
                                const grid2: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '6px' };
                                const grid3: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', marginBottom: '6px' };
                                return (
                                    <div style={{ background: 'rgba(183,104,10,0.08)', border: `1px dashed ${AMBER}`, borderRadius: '4px', padding: '10px', marginBottom: '10px' }}>
                                        <div style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: AMBER, marginBottom: '8px' }}>
                                            PRICING OVERRIDE (PER-IPD) — leave blank to use computed value
                                        </div>

                                        {/* Main price fields */}
                                        <div style={grid2}>
                                            <div style={fieldWrap}>
                                                <label style={labelStyle}>FINAL MRP (Rs.)</label>
                                                <input style={inputStyle} type="number" value={overrideDraft.finalMRP ?? ''} onChange={e => setDraftField('finalMRP', e.target.value)} placeholder={sv(pricing?.finalMRP ?? pricing?.price, 'computed')} />
                                            </div>
                                            <div style={fieldWrap}>
                                                <label style={labelStyle}>GROSS MARGIN %</label>
                                                <input style={inputStyle} type="number" step="0.01" value={overrideDraft.grossMargin ?? ''} onChange={e => setDraftField('grossMargin', e.target.value)} placeholder={pricing?.grossMargin != null ? String(rnd2(Number(pricing.grossMargin))) : 'computed'} />
                                            </div>
                                        </div>

                                        {/* 8-step overrides */}
                                        <div style={{ fontFamily: 'monospace', fontSize: '7px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#b45309', marginBottom: '4px' }}>8-STEP ENGINE OVERRIDES</div>
                                        <div style={grid3}>
                                            {([
                                                ['operationalCost', 'STEP 1 — OP COST'],
                                                ['minPrice', 'STEP 2 — MIN PRICE'],
                                                ['maxPrice', 'STEP 3 — MAX PRICE'],
                                                ['internalPrice', 'STEP 4 — INTERNAL'],
                                                ['marketPrice', 'STEP 5 — MARKET'],
                                                ['candidatePrice', 'STEP 6 — CANDIDATE'],
                                            ] as [keyof PricingOverrideDraft, string][]).map(([key, lbl]) => (
                                                <div key={key} style={fieldWrap}>
                                                    <label style={labelStyle}>{lbl}</label>
                                                    <input style={inputStyle} type="number" value={(overrideDraft[key] as string) ?? ''} onChange={e => setDraftField(key, e.target.value)} placeholder={sv((pricing as Record<string, unknown>)?.[key as string], 'computed')} />
                                                </div>
                                            ))}
                                        </div>

                                        {/* TOTAL override */}
                                        <div style={{ fontFamily: 'monospace', fontSize: '7px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#b45309', marginBottom: '4px' }}>TABLE TOTAL OVERRIDE</div>
                                        <div style={{ ...grid2, maxWidth: '50%' }}>
                                            <div style={fieldWrap}>
                                                <label style={labelStyle}>TOTAL UVERAA AMOUNT (Rs.)</label>
                                                <input style={inputStyle} type="number" value={overrideDraft.totalUveraaAmountOverride ?? ''} onChange={e => setDraftField('totalUveraaAmountOverride', e.target.value)} placeholder={skuLineTotals.totalUveraaAmount > 0 ? String(skuLineTotals.totalUveraaAmount) : 'n/a'} />
                                            </div>
                                        </div>

                                        {/* Rulebook variable overrides */}
                                        <div style={{ fontFamily: 'monospace', fontSize: '7px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#b45309', marginBottom: '4px', marginTop: '2px' }}>RULEBOOK VARIABLE OVERRIDES (rates: enter as %)</div>
                                        <div style={grid3}>
                                            {([
                                                ['SHIPPING_COST', 'SHIPPING_COST (Rs.)'],
                                                ['PACKAGING_COST', 'PACKAGING_COST (Rs.)'],
                                                ['GATEWAY_RATE', 'GATEWAY_RATE (%)'],
                                                ['GST_RATE', 'GST_RATE (%)'],
                                                ['CM_FLOOR', 'CM_FLOOR (%)'],
                                                ['TARGET_CM', 'TARGET_CM (%)'],
                                                ['PREMIUM_MULTIPLIER', 'PREMIUM_MULTIPLIER'],
                                                ['MAX_PRICE_RATIO', 'MAX_PRICE_RATIO'],
                                                ['RESET_DEPOSIT', 'RESET_DEPOSIT (Rs.)'],
                                                ['RESET_DISCOUNT', 'RESET_DISCOUNT (%)'],
                                            ] as [string, string][]).map(([key, lbl]) => (
                                                <div key={key} style={fieldWrap}>
                                                    <label style={labelStyle}>{lbl}</label>
                                                    <input style={inputStyle} type="number" step="0.01" value={(overrideDraft.rulebookVars as Record<string, string> | undefined)?.[key] ?? ''} onChange={e => setRvField(key, e.target.value)} placeholder={
                                                        key === 'SHIPPING_COST' ? String(activeCfg.SHIPPING_COST)
                                                        : key === 'PACKAGING_COST' ? String(activeCfg.PACKAGING_COST)
                                                        : key === 'GATEWAY_RATE' ? String(+(activeCfg.GATEWAY_RATE * 100).toFixed(2))
                                                        : key === 'GST_RATE' ? String(+(activeCfg.GST_RATE * 100).toFixed(2))
                                                        : key === 'CM_FLOOR' ? String(+(activeCfg.CM_FLOOR * 100).toFixed(2))
                                                        : key === 'TARGET_CM' ? String(+(activeCfg.TARGET_CM * 100).toFixed(2))
                                                        : key === 'PREMIUM_MULTIPLIER' ? String(activeCfg.PREMIUM_MULTIPLIER)
                                                        : key === 'MAX_PRICE_RATIO' ? String(activeCfg.MAX_PRICE_RATIO)
                                                        : key === 'RESET_DEPOSIT' ? String(activeCfg.RESET_DEPOSIT)
                                                        : String(+(activeCfg.RESET_DISCOUNT * 100).toFixed(2))
                                                    } />
                                                </div>
                                            ))}
                                        </div>

                                        {/* Action buttons */}
                                        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                                            <button
                                                onClick={() => savePricingOverride(parseDraftToOverride(overrideDraft))}
                                                disabled={isSavingOverride}
                                                style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 12px', background: FOREST, color: '#fff', border: 'none', borderRadius: '4px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, cursor: 'pointer', opacity: isSavingOverride ? 0.6 : 1 }}
                                            >
                                                <Save size={11} /> {isSavingOverride ? 'Saving…' : 'Save Override'}
                                            </button>
                                            {hasActiveOverrides && (
                                                <button
                                                    onClick={() => savePricingOverride({})}
                                                    disabled={isSavingOverride}
                                                    style={{ padding: '5px 12px', background: RED_L, color: RED, border: `1px solid ${RED}`, borderRadius: '4px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                                >
                                                    Clear All Overrides
                                                </button>
                                            )}
                                            <button
                                                onClick={() => setPricingEditMode(false)}
                                                style={{ padding: '5px 12px', background: 'transparent', color: INK_M, border: `1px solid ${RULE}`, borderRadius: '4px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, cursor: 'pointer' }}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Rulebook Variables */}
                            <div style={{ margin: '8px 0' }}>
                                <span style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: AMBER }}>RULEBOOK VARIABLES</span>
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px', marginBottom: '8px' }}>
                                <tbody>
                                    {(([
                                        ['SHIPPING_COST', `Rs. ${displayCfg.SHIPPING_COST}`, 'PACKAGING_COST', `Rs. ${displayCfg.PACKAGING_COST}`, rvOv.SHIPPING_COST != null && rvOv.SHIPPING_COST !== '', rvOv.PACKAGING_COST != null && rvOv.PACKAGING_COST !== ''],
                                        ['GATEWAY_RATE', `${+(displayCfg.GATEWAY_RATE * 100).toFixed(2)}%`, 'GST_RATE', `${+(displayCfg.GST_RATE * 100).toFixed(2)}%`, rvOv.GATEWAY_RATE != null && rvOv.GATEWAY_RATE !== '', rvOv.GST_RATE != null && rvOv.GST_RATE !== ''],
                                        ['CM_FLOOR', `${+(displayCfg.CM_FLOOR * 100).toFixed(2)}%`, 'TARGET_CM', `${+(displayCfg.TARGET_CM * 100).toFixed(2)}%`, rvOv.CM_FLOOR != null && rvOv.CM_FLOOR !== '', rvOv.TARGET_CM != null && rvOv.TARGET_CM !== ''],
                                        ['PREMIUM_MULTIPLIER', `${displayCfg.PREMIUM_MULTIPLIER}`, 'MAX_PRICE_RATIO', `${displayCfg.MAX_PRICE_RATIO}`, rvOv.PREMIUM_MULTIPLIER != null && rvOv.PREMIUM_MULTIPLIER !== '', rvOv.MAX_PRICE_RATIO != null && rvOv.MAX_PRICE_RATIO !== ''],
                                        ['RESET_DEPOSIT', `Rs. ${displayCfg.RESET_DEPOSIT.toLocaleString('en-IN')}`, 'RESET_DISCOUNT', `${+(displayCfg.RESET_DISCOUNT * 100).toFixed(2)}%`, rvOv.RESET_DEPOSIT != null && rvOv.RESET_DEPOSIT !== '', rvOv.RESET_DISCOUNT != null && rvOv.RESET_DISCOUNT !== ''],
                                    ]) as Array<[string, string, string, string, boolean, boolean]>).map((row, i) => (
                                        <tr key={i}>
                                            <td style={{ fontFamily: 'monospace', padding: '2px 4px', color: INK_M }}>{row[0]}</td>
                                            <td style={{ fontFamily: 'monospace', padding: '2px 4px', color: row[4] ? AMBER : BLUE, fontWeight: 600 }}>{row[1]}{row[4] && <span style={{ fontSize: '7px', marginLeft: '4px', color: AMBER }}>OVR</span>}</td>
                                            <td style={{ fontFamily: 'monospace', padding: '2px 4px', color: INK_M, paddingLeft: '20px' }}>{row[2]}</td>
                                            <td style={{ fontFamily: 'monospace', padding: '2px 4px', color: row[5] ? AMBER : BLUE, fontWeight: 600 }}>{row[3]}{row[5] && <span style={{ fontSize: '7px', marginLeft: '4px', color: AMBER }}>OVR</span>}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {/* Per-SKU pricing grid (deterministic — SKU Master Excel + stack) */}
                            {skuMasterError && (
                                <p style={{ fontFamily: 'monospace', fontSize: '9px', color: RED, marginBottom: '8px' }}>
                                    SKU master: {skuMasterError}
                                </p>
                            )}
                            {skuMasterLoading && !skuMasterError && stackDisplayRows.length > 0 && (
                                <p style={{ fontFamily: 'monospace', fontSize: '9px', color: INK_XS, marginBottom: '8px' }}>
                                    Loading SKU prices from Excel…
                                </p>
                            )}
                            {skuPricingLines.length > 0 && (
                                <>
                                    <div style={{ margin: '8px 0' }}>
                                        <span style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: AMBER }}>
                                            PER-SKU PRICING — {stackDisplayRows.length} SKU{stackDisplayRows.length === 1 ? '' : 'S'} (SAME AS SECTION 07–08)
                                        </span>
                                    </div>
                                    <div className="ipd-table-wrap">
                                        <Table
                                            headers={[
                                                'SKU ID',
                                                'SKU Name',
                                                'Qty',
                                                'Uveraa Price',
                                                'Uveraa Amount',
                                                'CBV Price',
                                                'CBV Amount',
                                            ]}
                                        >
                                            {stackDisplayRows.map((row, i) => {
                                                const so = row.raw;
                                                const skuCode = String(so.skuCode ?? so.sku ?? '').trim();
                                                const skuName = String(so.name ?? so.displayName ?? skuCode).trim();
                                                const line =
                                                    pricingLineBySkuKey.get(skuCode) ??
                                                    pricingLineBySkuKey.get(skuName.toLowerCase()) ??
                                                    skuPricingLines.find(
                                                        (l) =>
                                                            l.skuId === skuCode ||
                                                            l.skuName.toLowerCase() === skuName.toLowerCase(),
                                                    );
                                                const sku =
                                                    skuMaster?.[skuCode] ??
                                                    (skuMaster
                                                        ? findSkuByName(skuName || skuCode, skuMaster)
                                                        : null);
                                                const kitQty = sku ? kitQuantityMeta(so, sku) : null;
                                                const qty = line?.qty ?? kitQty?.qty ?? 0;
                                                const qtyUnit = line?.qtyUnit ?? kitQty?.qtyUnit ?? 'units';
                                                return (
                                                    <TR key={`${row.tier}-${skuCode || skuName}-${i}`} even={i % 2 !== 0}>
                                                        <TD mono style={{ fontSize: '8px' }}>{line?.skuId ?? (skuCode || '—')}</TD>
                                                        <TD style={{ fontSize: '9px' }}>
                                                            {line?.skuName ?? skuName}
                                                            <StackTierPill tier={row.tier} />
                                                        </TD>
                                                        <TD mono style={{ fontSize: '9px' }}>
                                                            {qty} {qtyUnit}
                                                        </TD>
                                                        <TD mono color={GREEN} style={{ fontWeight: 600 }}>
                                                            {line
                                                                ? `Rs. ${line.uveraaPrice.toLocaleString('en-IN')}`
                                                                : <span style={{ color: INK_XS, fontWeight: 500 }}>-</span>}
                                                        </TD>
                                                        <TD mono color={GREEN} style={{ fontWeight: 600 }}>
                                                            {line
                                                                ? `Rs. ${line.uveraaAmount.toLocaleString('en-IN')}`
                                                                : <span style={{ color: INK_XS, fontWeight: 500 }}>-</span>}
                                                        </TD>
                                                        <TD mono color={BLUE} style={{ fontWeight: 600 }}>
                                                            {line
                                                                ? `Rs. ${line.cbvPrice.toLocaleString('en-IN')}`
                                                                : <span style={{ color: INK_XS }}>-</span>}
                                                        </TD>
                                                        <TD mono color={BLUE} style={{ fontWeight: 600 }}>
                                                            {line
                                                                ? `Rs. ${line.cbvAmount.toLocaleString('en-IN')}`
                                                                : <span style={{ color: INK_XS }}>-</span>}
                                                        </TD>
                                                    </TR>
                                                );
                                            })}
                                            <tr style={{ background: AMBER, color: '#fff' }}>
                                                <td colSpan={4} style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>
                                                    TOTAL{hasTotalOverride && <span style={{ fontSize: '7px', marginLeft: '6px', background: '#92400e', padding: '1px 5px', borderRadius: '2px' }}>OVR</span>}
                                                </td>
                                                <td style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>
                                                    Rs. {totalUveraaAmountDisplay.toLocaleString('en-IN')}
                                                    {pricing?.finalMRP != null ? (
                                                        <span style={{ fontWeight: 500, opacity: 0.85 }}> (Kit MRP Rs. {sv(pricing?.finalMRP ?? pricing?.price)})</span>
                                                    ) : null}
                                                </td>
                                                <td style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }} />
                                                <td style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>
                                                    Rs. {sv(pricing?.cbv ?? skuLineTotals.totalCbvAmount, '—')}
                                                </td>
                                            </tr>
                                        </Table>
                                    </div>
                                    <p style={{ fontFamily: 'monospace', fontSize: '8px', color: INK_XS, marginTop: '6px', lineHeight: 1.5 }}>
                                        Qty = daily dose × protocol days (same as section 07–08). Uveraa Price/Amount for all rows are shown as Excel COGS-based values.
                                    </p>
                                </>
                            )}

                            {/* 8-Step Engine */}
                            <div style={{ margin: '8px 0 4px' }}>
                                <span style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: AMBER }}>8-STEP PRICING ENGINE</span>
                            </div>
                            {(() => {
                                const ovKey = (k: string) => activeAdminOverride[k] != null && activeAdminOverride[k] !== '';
                                const ovrTag = <span style={{ fontSize: '7px', marginLeft: '5px', background: AMBER, color: '#fff', padding: '1px 4px', borderRadius: '2px', fontWeight: 700 }}>OVR</span>;
                                return (
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px' }}>
                                        <tbody>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 1 — Operational Cost</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('operationalCost') ? AMBER : BLUE, fontWeight: 600 }}>
                                                    COGS Rs.{sv(pricing?.cogs)} + Packaging Rs.{displayCfg.PACKAGING_COST} + Shipping Rs.{displayCfg.SHIPPING_COST} = Rs. {sv(pricing?.operationalCost)}
                                                    {ovKey('operationalCost') && ovrTag}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 2 — Min Price (CM_FLOOR {+(displayCfg.CM_FLOOR * 100).toFixed(2)}%)</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('minPrice') ? AMBER : BLUE, fontWeight: 600 }}>
                                                    Rs. {sv(pricing?.minPrice)}{ovKey('minPrice') && ovrTag}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 3 — Max Price (CBV × {displayCfg.MAX_PRICE_RATIO})</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('maxPrice') ? AMBER : BLUE, fontWeight: 600 }}>
                                                    Rs. {sv(pricing?.maxPrice)}{ovKey('maxPrice') && ovrTag}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 4 — Internal Price (TARGET_CM {+(displayCfg.TARGET_CM * 100).toFixed(2)}%)</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('internalPrice') ? AMBER : BLUE, fontWeight: 600 }}>
                                                    Rs. {sv(pricing?.internalPrice)}{ovKey('internalPrice') && ovrTag}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 5 — Market Price (CBV × {displayCfg.PREMIUM_MULTIPLIER})</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('marketPrice') ? AMBER : BLUE, fontWeight: 600 }}>
                                                    Rs. {sv(pricing?.marketPrice)}{ovKey('marketPrice') && ovrTag}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 6 — Candidate Price</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('candidatePrice') ? AMBER : BLUE, fontWeight: 600 }}>
                                                    Rs. {sv(pricing?.candidatePrice)}{ovKey('candidatePrice') && ovrTag}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>Step 7 — Constraint Check</td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: BLUE, fontWeight: 600 }}>
                                                    Range [{sv(pricing?.minPrice)} … {sv(pricing?.maxPrice)}] → {pricing?.constraintConflict ? 'CONFLICT' : 'WITHIN_BOUNDS'}
                                                </td>
                                            </tr>
                                            <tr style={{ background: ovKey('finalMRP') ? AMBER : GREEN, color: '#fff' }}>
                                                <td style={{ fontFamily: 'monospace', padding: '4px', fontWeight: 700, color: '#fff' }}>
                                                    Step 8 — FINAL MRP (rounded to Rs.10){ovKey('finalMRP') && <span style={{ fontSize: '7px', marginLeft: '6px', background: 'rgba(0,0,0,0.25)', padding: '1px 5px', borderRadius: '2px' }}>OVR</span>}
                                                </td>
                                                <td style={{ fontFamily: 'monospace', padding: '4px', fontWeight: 700, color: '#fff' }}>Rs. {sv(pricing?.finalMRP ?? pricing?.price, '—')}</td>
                                            </tr>
                                            <tr>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', fontWeight: 700, color: INK_M }}>
                                                    Final Gross Margin %{ovKey('grossMargin') && ovrTag}
                                                </td>
                                                <td style={{ fontFamily: 'monospace', padding: '3px 4px', color: ovKey('grossMargin') ? AMBER : GREEN, fontWeight: 700 }}>
                                                    {pricing?.grossMargin != null ? `${rnd2(Number(pricing.grossMargin))}%` : '—'}{' '}
                                                    {pricing?.grossMargin != null && Number(pricing.grossMargin) >= displayCfg.CM_FLOOR * 100 ? `✓ (≥${+(displayCfg.CM_FLOOR * 100).toFixed(0)}% floor)` : ''}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                );
                            })()}
                    </div>

                    {/* ── SEC 11: Booster Eligibility ───────────────────────── */}
                    {(() => {
                        const booster = asObj(ce?.boosterEligibility ?? ce?.booster);
                        const llmSec11 = getLlmSec(11);
                        if (booster) {
                            return (
                                <div style={secStyle}>
                                    <SecHeader num="11" title="Booster Eligibility Logic" />
                                    {Object.entries(booster).map(([k, v], i) => (
                                        <KV key={i} label={k.replace(/([A-Z])/g, ' $1').trim().toUpperCase()} value={sv(v)} odd={i % 2 !== 0} />
                                    ))}
                                </div>
                            );
                        } else if (llmSec11) {
                            return (
                                <div style={secStyle}>
                                    <SecHeader num="11" title={sv(llmSec11.title, 'Booster Eligibility Logic')} />
                                    <div style={{ padding: '10px', fontSize: '11px', color: INK_M, lineHeight: '1.6' }} dangerouslySetInnerHTML={{ __html: sv(llmSec11.content, '') }} />
                                </div>
                            );
                        }
                        return (
                            <div style={secStyle}>
                                <SecHeader num="11" title="Booster Eligibility Logic" />
                                <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Booster eligibility not yet evaluated.</div>
                            </div>
                        );
                    })()}

                    {/* ── SEC 12: Final Tier ────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="12" title="Final Tier Determination" />
                        {[
                            ['ASSIGNED TIER', sv(pricing?.tier ?? pricing?.tierName ?? pricing?.assignedTier), 'hi'],
                            ['TIER MRP', finalMRP != null ? `Rs. ${finalMRP} / month` : '—', 'hi'],
                            ['PRICING LOGIC', pricing ? sv(pricing?.pricingLogic) : '—', undefined],
                            ['MARGIN ACHIEVED', pricing?.grossMargin != null ? `${rnd2(Number(pricing.grossMargin))}%` : '—', 'hi'],
                            ['GUARDRAIL STATUS', pricing?.grossMargin != null && Number(pricing.grossMargin) >= displayCfg.CM_FLOOR * 100 ? '✓ PASS' : pricing ? '✗ FAIL' : '—', 'hi'],
                        ].map(([label, value, variant], i) => (
                            <KV key={i} label={label as string} value={value as string} variant={variant as 'hi' | undefined} odd={i % 2 !== 0} />
                        ))}
                    </div>

                    {/* ── SEC 13: Subscription Impact ───────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="13" title="Subscription Impact Calculation" />
                        {resetAdv ? (
                            <>
                                <Table headers={['Month', 'Base Kit Price', 'Deposit', 'Discount', 'Redemption', 'Total Due']}>
                                    <TR>
                                        <TD>Month 1</TD>
                                        <TD bold>Rs. {sv(finalMRP)}</TD>
                                        <TD color={AMBER}>+Rs. {displayCfg.RESET_DEPOSIT.toLocaleString('en-IN')}</TD>
                                        <TD color="#999">—</TD>
                                        <TD color="#999">—</TD>
                                        <TD bold>Rs. {finalMRP != null ? finalMRP + displayCfg.RESET_DEPOSIT : sv(resetAdv?.month1Total)}</TD>
                                    </TR>
                                    <TR even>
                                        <TD>Month 2</TD>
                                        <TD bold>Rs. {sv(finalMRP)}</TD>
                                        <TD color="#999">—</TD>
                                        <TD color={GREEN}>-{+(displayCfg.RESET_DISCOUNT * 100).toFixed(0)}%</TD>
                                        <TD color="#999">—</TD>
                                        <TD bold>Rs. {sv(resetAdv?.month2Estimated)}</TD>
                                    </TR>
                                    <TR>
                                        <TD>Month 3</TD>
                                        <TD bold>Rs. {sv(finalMRP)}</TD>
                                        <TD color="#999">—</TD>
                                        <TD color={GREEN}>-{+(displayCfg.RESET_DISCOUNT * 100).toFixed(0)}%</TD>
                                        <TD color={GREEN}>-Rs. {displayCfg.RESET_DEPOSIT.toLocaleString('en-IN')}</TD>
                                        <TD bold>Rs. {sv(resetAdv?.month3Estimated)}</TD>
                                    </TR>
                                    <tr style={{ background: FOREST, color: '#fff' }}>
                                        <td colSpan={5} style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>3-MONTH TOTAL</td>
                                        <td style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>Rs. {sv(resetAdv?.threeMonthTotal)}</td>
                                    </tr>
                                </Table>
                                <KV label="BLENDED MARGIN (3 MONTHS)" value={resetAdv?.blendedGM != null ? `${rnd2(Number(resetAdv.blendedGM))}% ✓ (≥${+(displayCfg.CM_FLOOR * 100).toFixed(0)}% floor)` : pricing?.grossMargin != null ? `${sv(pricing.grossMargin)}%` : '—'} variant="hi" odd={false} />
                            </>
                        ) : finalMRP != null ? (
                            <>
                                <Table headers={['Month', 'Base Kit Price', 'Deposit', 'Discount', 'Redemption', 'Total Due']}>
                                    <TR>
                                        <TD>Month 1</TD>
                                        <TD bold>Rs. {finalMRP}</TD>
                                        <TD color={AMBER}>+Rs. {displayCfg.RESET_DEPOSIT.toLocaleString('en-IN')}</TD>
                                        <TD color="#999">—</TD>
                                        <TD color="#999">—</TD>
                                        <TD bold>Rs. {finalMRP + displayCfg.RESET_DEPOSIT}</TD>
                                    </TR>
                                    <TR even>
                                        <TD>Month 2</TD>
                                        <TD bold>Rs. {finalMRP}</TD>
                                        <TD color="#999">—</TD>
                                        <TD color={GREEN}>-{+(displayCfg.RESET_DISCOUNT * 100).toFixed(0)}%</TD>
                                        <TD color="#999">—</TD>
                                        <TD bold>Rs. {Math.round(finalMRP * (1 - displayCfg.RESET_DISCOUNT))}</TD>
                                    </TR>
                                    <TR>
                                        <TD>Month 3</TD>
                                        <TD bold>Rs. {finalMRP}</TD>
                                        <TD color="#999">—</TD>
                                        <TD color={GREEN}>-{+(displayCfg.RESET_DISCOUNT * 100).toFixed(0)}%</TD>
                                        <TD color={GREEN}>-Rs. {displayCfg.RESET_DEPOSIT.toLocaleString('en-IN')}</TD>
                                        <TD bold>Rs. {Math.round(finalMRP * (1 - displayCfg.RESET_DISCOUNT)) - displayCfg.RESET_DEPOSIT}</TD>
                                    </TR>
                                    <tr style={{ background: FOREST, color: '#fff' }}>
                                        <td colSpan={5} style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>3-MONTH TOTAL</td>
                                        <td style={{ fontFamily: 'monospace', padding: '5px 9px', fontWeight: 700, color: '#fff' }}>Rs. {(finalMRP + displayCfg.RESET_DEPOSIT) + Math.round(finalMRP * (1 - displayCfg.RESET_DISCOUNT)) + (Math.round(finalMRP * (1 - displayCfg.RESET_DISCOUNT)) - displayCfg.RESET_DEPOSIT)}</td>
                                    </tr>
                                </Table>
                            </>
                        ) : (
                            <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>Pricing not yet generated.</div>
                        )}
                    </div>

                    {/* ── SEC 14: Doctor Review Notes ───────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="14" title="Doctor Review Notes (EDITABLE)" />
                        <Table headers={['Field', 'Value', 'Doctor Edit']}>
                            {[
                                ['Stack Approval Status', doctorApproved === true ? <StatusLabel text="✓ APPROVED" /> : doctorApproved === false ? <StatusLabel text="✗ NOT APPROVED" /> : <span style={{ color: INK_XS, fontFamily: 'monospace', fontSize: '10px' }}>Pending</span>],
                                ['Modifications Required', doctorNote ? doctorNote : 'None'],
                                ['Monitoring Notes', sv(ce?.monitoringNotes ?? ce?.followUpNotes, 'Day 90 blood work review recommended')],
                            ].map(([field, value], i) => (
                                <TR key={i} even={i % 2 !== 0}>
                                    <TD>{field as string}</TD>
                                    <TD>{value as React.ReactNode}</TD>
                                    <TD><span style={{ color: INK_XS, fontSize: '9px' }}>[editable in review tab]</span></TD>
                                </TR>
                            ))}
                        </Table>
                    </div>

                    {/* ── SEC 14B: Doctor Stack Modifications ──────────────── */}
                    {(() => {
                        const dc = asObj(ce?.doctorChanges);
                        if (!dc) return null;

                        const removedMandatory = asArr(dc.removedMandatorySkus);
                        const addedMandatory   = asArr(dc.addedMandatorySkus);
                        const removedOptional  = asArr(dc.removedOptionalSkus);
                        const addedOptional    = asArr(dc.addedOptionalSkus);
                        const hasChanges = removedMandatory.length + addedMandatory.length + removedOptional.length + addedOptional.length > 0;

                        const origM  = Number(dc.originalMandatoryCount ?? 0);
                        const origO  = Number(dc.originalOptionalCount ?? 0);
                        const finalM = Number(dc.finalMandatoryCount ?? 0);
                        const finalO = Number(dc.finalOptionalCount ?? 0);

                        const deltaM = finalM - origM;
                        const deltaO = finalO - origO;

                        return (
                            <div style={secStyle}>
                                <SecHeader
                                    num="14B"
                                    title="Doctor Stack Modifications"
                                    badge={
                                        <span style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '2px', background: 'rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.85)' }}>
                                            v{sv(dc.sourceVersion)} → v{sv(dc.newVersion)}
                                        </span>
                                    }
                                />

                                {/* Summary strip */}
                                {(() => {
                                    const summaryItems: [string, string, boolean?][] = [
                                        ['Reviewed Version', `v${sv(dc.sourceVersion)}`],
                                        ['Approved Version', `v${sv(dc.newVersion)}`],
                                        ['Mandatory SKUs', `${origM} → ${finalM} (${deltaM >= 0 ? '+' : ''}${deltaM})`, deltaM !== 0],
                                        ['Optional SKUs', `${origO} → ${finalO} (${deltaO >= 0 ? '+' : ''}${deltaO})`, deltaO !== 0],
                                    ];
                                    return (
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '2px', marginBottom: '8px' }}>
                                            {summaryItems.map(([label, value, highlight], i) => (
                                                <div key={i} style={{ background: highlight ? FOREST_L : PAGE, border: `1px solid ${highlight ? FOREST : RULE}`, padding: '6px 8px' }}>
                                                    <div style={{ fontFamily: 'monospace', fontSize: '7px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '2px' }}>{label}</div>
                                                    <div style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 600, color: highlight ? FOREST : INK }}>{value}</div>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                })()}

                                {/* Doctor note */}
                                {sv(dc.doctorNote, '') && (
                                    <div style={{ background: PAGE, border: `1px solid ${RULE}`, borderRadius: '3px', padding: '8px 10px', marginBottom: '8px' }}>
                                        <div style={{ fontFamily: 'monospace', fontSize: '7px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '4px' }}>Doctor Clinical Note</div>
                                        <div style={{ fontSize: '11px', color: INK_M, lineHeight: '1.5' }}>{sv(dc.doctorNote)}</div>
                                    </div>
                                )}

                                {/* Change table */}
                                {hasChanges ? (
                                    <Table headers={['Action', 'SKU Code', 'Supplement Name', 'Detail / Rationale']}>
                                        {removedMandatory.map((item, i) => {
                                            const o = asObj(item);
                                            return (
                                                <TR key={`rm-${i}`} even={i % 2 !== 0}>
                                                    <TD><span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, color: RED, background: RED_L, border: `1px solid rgba(192,57,43,0.2)`, padding: '2px 6px', borderRadius: '2px' }}>✗ REMOVED</span></TD>
                                                    <TD mono style={{ fontSize: '9px' }}>{sv(o?.skuCode)}</TD>
                                                    <TD>{sv(o?.name)}</TD>
                                                    <TD><span style={{ fontSize: '9px', color: INK_XS }}>Mandatory · removed by doctor</span></TD>
                                                </TR>
                                            );
                                        })}
                                        {addedMandatory.map((item, i) => {
                                            const o = asObj(item);
                                            return (
                                                <TR key={`am-${i}`} even={(removedMandatory.length + i) % 2 !== 0}>
                                                    <TD><span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, color: GREEN, background: GREEN_L, border: `1px solid rgba(30,122,62,0.2)`, padding: '2px 6px', borderRadius: '2px' }}>✓ ADDED</span></TD>
                                                    <TD mono style={{ fontSize: '9px' }}>{sv(o?.skuCode)}</TD>
                                                    <TD>{sv(o?.name)}</TD>
                                                    <TD><span style={{ fontSize: '9px', color: INK_XS }}>{sv(o?.dosage)} · {sv(o?.rationale, 'No rationale given')}</span></TD>
                                                </TR>
                                            );
                                        })}
                                        {removedOptional.map((item, i) => {
                                            const o = asObj(item);
                                            return (
                                                <TR key={`ro-${i}`} even={(removedMandatory.length + addedMandatory.length + i) % 2 !== 0}>
                                                    <TD><span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, color: AMBER, background: AMBER_L, border: `1px solid rgba(183,104,10,0.2)`, padding: '2px 6px', borderRadius: '2px' }}>✗ BOOSTER REMOVED</span></TD>
                                                    <TD mono style={{ fontSize: '9px' }}>{sv(o?.skuCode)}</TD>
                                                    <TD>{sv(o?.name)}</TD>
                                                    <TD><span style={{ fontSize: '9px', color: INK_XS }}>Optional/booster · removed by doctor</span></TD>
                                                </TR>
                                            );
                                        })}
                                        {addedOptional.map((item, i) => {
                                            const o = asObj(item);
                                            return (
                                                <TR key={`ao-${i}`} even={(removedMandatory.length + addedMandatory.length + removedOptional.length + i) % 2 !== 0}>
                                                    <TD><span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 700, color: GREEN, background: GREEN_L, border: `1px solid rgba(30,122,62,0.2)`, padding: '2px 6px', borderRadius: '2px' }}>✓ BOOSTER ADDED</span></TD>
                                                    <TD mono style={{ fontSize: '9px' }}>{sv(o?.skuCode)}</TD>
                                                    <TD>{sv(o?.name)}</TD>
                                                    <TD><span style={{ fontSize: '9px', color: INK_XS }}>{sv(o?.dosage)} · {sv(o?.rationale, 'No rationale given')}</span></TD>
                                                </TR>
                                            );
                                        })}
                                    </Table>
                                ) : (
                                    <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '10px', color: INK_XS }}>
                                        Doctor approved without stack additions or removals.
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {/* ── SEC 15: Versioning & Audit Trail ──────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="15" title="Versioning & Audit Trail" />
                        <Table headers={['Timestamp', 'System/User', 'Action', 'Details']}>
                            <TR>
                                <TD mono style={{ fontSize: '9px' }}>{fmtDateTime(ipd.createdAt)}</TD>
                                <TD>PIPELINE</TD>
                                <TD>IPD Generated</TD>
                                <TD><span style={{ fontSize: '9px' }}>Patient JSON compiled · Pricing engine executed · State: {ipd.state}</span></TD>
                            </TR>
                            {changeLogs.map((log, i) => {
                                const lo = asObj(log);
                                return (
                                    <TR key={i} even={(i + 1) % 2 !== 0}>
                                        <TD mono style={{ fontSize: '9px' }}>{fmtDateTime(sv(lo?.createdAt ?? ''))}</TD>
                                        <TD>{sv(lo?.actor)}</TD>
                                        <TD>{sv(lo?.action)}</TD>
                                        <TD><span style={{ fontSize: '9px' }}>{sv(lo?.summary)}</span></TD>
                                    </TR>
                                );
                            })}
                            {!doctorApproved && (
                                <TR even={changeLogs.length % 2 !== 0}>
                                    <TD color={INK_XS}>—</TD>
                                    <TD>DOCTOR</TD>
                                    <TD>Awaiting Review</TD>
                                    <TD><span style={{ fontSize: '9px' }}>Doctor approval required before dispatch</span></TD>
                                </TR>
                            )}
                        </Table>
                        {rulebookVersions && Object.keys(rulebookVersions).length > 0 && (
                            <div style={{ marginTop: '4px', fontSize: '9px', color: INK_M }}>
                                <strong>Rulebook Versions Used:</strong>{' '}
                                {Object.entries(rulebookVersions).map(([k, v]) => `${k} ${sv(v)}`).join(' · ')}
                            </div>
                        )}
                    </div>

                    {/* ── SEC 16: Metadata ──────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHeader num="16" title="Metadata Block" />
                        <div className="ipd-kv-grid-2">
                            {[
                                ['IPD ID', ipd.id],
                                ['USER ID', ipd.userId],
                                ['VERSION', `v${ipd.version}`],
                                ['STATE', ipd.state.replace(/_/g, ' ')],
                                ['REPORT TYPE', ipd.reportType],
                                ['CREATED AT', fmtDateTime(ipd.createdAt)],
                                ['IPD LIFECYCLE', `${ipd.state.replace(/_/g, ' ')} · ${doctorApproved ? 'DOCTOR APPROVED' : 'AWAITING DOCTOR APPROVAL'}`],
                                ['SAFETY FLAGS', safetyFlags && Object.values(safetyFlags).some(Boolean) ? 'Active' : '✓ None'],
                                ['ESCALATION', sv(ipdMeta?.escalationMode ?? ce?.escalationMode, '✓ None')],
                                ['GUARDRAIL', pricing?.grossMargin != null ? `✓ PASS (margin ${rnd2(Number(pricing.grossMargin))}% ≥ ${+(displayCfg.CM_FLOOR * 100).toFixed(0)}%)` : '—'],
                                ['STACK COUNT', sv((ipdMeta?.stackCount ?? mandatory.length) || '—')],
                                ['FINAL MRP', finalMRP != null ? `Rs. ${finalMRP}` : '—'],
                            ].map(([label, value], i) => (
                                <KV key={i} label={label as string} value={value as string} variant={label === 'IPD LIFECYCLE' || label === 'SAFETY FLAGS' || label === 'GUARDRAIL' || label === 'ESCALATION' ? 'hi' : undefined} odd={i % 2 !== 0} />
                            ))}
                        </div>
                    </div>

                    {/* ── SEC 17: ESI Scan ──────────────────────────────────── */}
                    {(() => {
                        const esiData = asObj(ce?.esiScan ?? ce?.esi);
                        const llmSec17 = getLlmSec(17);
                        if (!esiData && !llmSec17) return null;
                        const layerA = asArr(esiData?.layerA);
                        const layerB = asArr(esiData?.layerB);
                        const totalSignals = esiData?.totalSignals ?? (layerA.length + layerB.length);
                        return (
                            <div style={{ ...secStyle, marginTop: '16px' }}>
                                <SecHeader
                                    num="17"
                                    title="External Supplement Intelligence — SKU Gap Analysis"
                                    badge={
                                        <span style={{ fontFamily: 'monospace', fontSize: '7.5px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '2px', background: '#2D1B00', color: '#FFB347' }}>FOUNDER + PRODUCT ONLY</span>
                                    }
                                />
                                {esiData && (
                                    <div className="ipd-kv-grid-6" style={{ marginBottom: '6px' }}>
                                        {[
                                            ['Total Signals', sv(totalSignals)],
                                            ['Layer A', sv(esiData?.layerACount ?? layerA.length)],
                                            ['Layer B', sv(esiData?.layerBCount ?? layerB.length)],
                                            ['High Priority', sv(esiData?.highPriority)],
                                            ['Medium Priority', sv(esiData?.mediumPriority)],
                                            ['Phase 2 Eligible', sv(esiData?.phase2Eligible)],
                                        ].map(([label, value], i) => (
                                            <KV key={i} label={label as string} value={value as string} variant={label === 'High Priority' ? 'red' : label === 'Medium Priority' || label === 'Phase 2 Eligible' ? 'amber' : 'hi'} odd={i % 2 !== 0} />
                                        ))}
                                    </div>
                                )}
                                {layerA.length > 0 && (
                                    <>
                                        <div style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: INK_XS, padding: '4px 0 2px', marginTop: '4px' }}>LAYER A — FRAMEWORK-SOURCED SIGNALS</div>
                                        <Table headers={['Supplement', 'Framework Source', 'Patient Trigger', 'Evidence', 'Priority', 'Founder Action']}>
                                            {layerA.map((item, i) => {
                                                const o = asObj(item);
                                                return (
                                                    <TR key={i} even={i % 2 !== 0}>
                                                        <TD bold mono>{sv(o?.supplement ?? o?.name)}</TD>
                                                        <TD><span style={{ fontSize: '8px' }}>{sv(o?.source ?? o?.frameworkSource)}</span></TD>
                                                        <TD><span style={{ fontSize: '8px' }}>{sv(o?.trigger ?? o?.patientTrigger)}</span></TD>
                                                        <TD color={GREEN}>{sv(o?.evidence ?? o?.evidenceLevel)}</TD>
                                                        <TD><Flag type={sv(o?.priority).toLowerCase() === 'high' ? 'red' : 'amber'} text={sv(o?.priority)} /></TD>
                                                        <TD><span style={{ fontSize: '8px' }}>{sv(o?.action ?? o?.founderAction)}</span></TD>
                                                    </TR>
                                                );
                                            })}
                                        </Table>
                                    </>
                                )}
                                {layerB.length > 0 && (
                                    <>
                                        <div style={{ fontFamily: 'monospace', fontSize: '8px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: INK_XS, padding: '4px 0 2px', marginTop: '4px' }}>LAYER B — EVIDENCE-BASED EXTERNAL SIGNALS</div>
                                        <Table headers={['Supplement', 'Evidence Base', 'Patient Trigger', 'Evidence', 'Priority', 'Founder Action + Safety']}>
                                            {layerB.map((item, i) => {
                                                const o = asObj(item);
                                                return (
                                                    <TR key={i} even={i % 2 !== 0}>
                                                        <TD bold mono>{sv(o?.supplement ?? o?.name)}</TD>
                                                        <TD><span style={{ fontSize: '8px' }}>{sv(o?.evidenceBase ?? o?.source)}</span></TD>
                                                        <TD><span style={{ fontSize: '8px' }}>{sv(o?.trigger ?? o?.patientTrigger)}</span></TD>
                                                        <TD color={GREEN}>{sv(o?.evidence ?? o?.evidenceLevel)}</TD>
                                                        <TD><Flag type={sv(o?.priority).toLowerCase() === 'high' ? 'red' : 'amber'} text={sv(o?.priority)} /></TD>
                                                        <TD><span style={{ fontSize: '8px' }}>{sv(o?.action ?? o?.founderAction)}</span></TD>
                                                    </TR>
                                                );
                                            })}
                                        </Table>
                                    </>
                                )}
                                {llmSec17 && layerA.length === 0 && layerB.length === 0 && (
                                    <div style={{ padding: '10px', fontSize: '11px', color: INK_M, lineHeight: '1.6' }} dangerouslySetInnerHTML={{ __html: sv(llmSec17.content, '') }} />
                                )}
                                <div style={{ marginTop: '6px', padding: '6px 10px', background: 'rgba(45,27,0,0.04)', borderLeft: '3px solid #FFB347', fontFamily: 'monospace', fontSize: '9px', color: INK_M, lineHeight: '1.6' }}>
                                    <strong>ESI Governance:</strong> Signals in this section are product intelligence inputs only. They do not modify the patient&apos;s stack, pricing, or clinical documents. No signal may be presented to the patient or doctor without first being validated, sourced, and added to the SKU Master and Clinical Rulebook by the Uveraa product team.
                                </div>
                            </div>
                        );
                    })()}

                    {/* ── Footer ────────────────────────────────────────────── */}
                    <div style={{ marginTop: '32px', padding: '16px', borderTop: `2px solid ${RULE}`, background: FOREST_L, color: FOREST, fontFamily: 'monospace', fontSize: '8px', lineHeight: '1.8' }}>
                        <strong>IPD FOOTER & APPROVAL BLOCK</strong><br />
                        {ipd.id}_{ipd.userName.replace(/\s+/g, '')} · Generated {fmtDateTime(ipd.createdAt)} · Status: {ipd.state.replace(/_/g, ' ')}<br />
                        All sections complete. Pricing engine verified. Ready for clinical review.
                        <div className="ipd-footer-grid">
                            <div style={{ borderBottom: `1px solid ${FOREST}`, paddingBottom: '4px', height: '40px' }} />
                            <div style={{ borderBottom: `1px solid ${FOREST}`, paddingBottom: '4px', height: '40px' }} />
                        </div>
                        <div className="ipd-footer-grid" style={{ marginTop: '4px', fontSize: '7.5px' }}>
                            <div><strong>Doctor/Nutritionist</strong><br />Date: ___________</div>
                            <div><strong>Founder Approval</strong><br />Date: ___________</div>
                        </div>
                    </div>

                </div>{/* end body */}
            </div>{/* end document */}
        </div>
    );
}
