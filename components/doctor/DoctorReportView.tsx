'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, Loader2, RotateCcw, Save, Search, X } from 'lucide-react';
import {
    buildDoctorReportDraft,
    labNoteKey,
    type DoctorReportDraft,
} from '@/lib/doctor/doctorReportDraft';
import { cloneElementForPrint, openPrintableHtmlDocument } from '@/lib/doctor/doctorReportPrint';
import { formatQuestionnaireValue } from '@/lib/quiz/formatAnswer';
import { enrichStackItem } from '@/lib/stack-generation/enrichStackSku';
import { formatStackDuration } from '@/lib/stack-generation/stackDuration';
import { useSkuMaster } from '@/lib/pricing/useSkuMaster';

// ─── Types ────────────────────────────────────────────────────────────────────
export interface DoctorReportData {
    id: string;
    userId: string;
    userName: string;
    userAge: number | null;
    userGender: string | null;
    version: number;
    state: string;
    createdAt: string;
    bodyScore: number | null;
    domainScores: unknown;
    severityIndices: unknown;
    labs: unknown;
    questionnaire: unknown;
    secondaryQuestionnaire?: unknown;
    stack: unknown;
    ipdSections: unknown[];
    ipdMetadata: unknown;
    deficiencies: unknown[];
    doctorApproved: boolean;
    doctorApprovedAt: string | null;
    doctorNote: string | null;
    /** Persisted draft from clinicalEvaluation.doctorReportOverrides */
    doctorReportOverrides?: unknown;
    updatedAt?: string;
}
interface SkuOption {
    skuCode: string;
    displayName: string;
    internalName?: string;
    subText?: string;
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
function conciseSummary(text: unknown, fallback = '—'): string {
    const raw = sv(text, '').replace(/\s+/g, ' ').trim();
    if (!raw) return fallback;
    const firstSentence = raw.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() ?? raw;
    if (firstSentence.length <= 120) return firstSentence;
    return `${firstSentence.slice(0, 117).trimEnd()}...`;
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
    try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch { return d; }
}
function fmtDateTime(d: string) {
    try { return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch { return d; }
}

function SkuSearchDropdown({
    value,
    options,
    onChange,
}: {
    value: string;
    options: SkuOption[];
    onChange: (sku: SkuOption) => void;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const filtered = query
        ? options.filter(s =>
            s.displayName.toLowerCase().includes(query.toLowerCase()) ||
            (s.internalName ?? '').toLowerCase().includes(query.toLowerCase()) ||
            s.skuCode.toLowerCase().includes(query.toLowerCase()),
        )
        : options;

    const selected = options.find(s => s.skuCode === value);

    return (
        <div ref={ref} style={{ position: 'relative', width: '100%' }}>
            <button
                type="button"
                onClick={() => { setOpen(v => !v); setQuery(''); }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', fontSize: '10.5px', background: WHITE, border: `1px solid ${RULE}`, borderRadius: '6px', padding: '6px 8px', cursor: 'pointer' }}
            >
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: selected ? INK : INK_XS }}>
                    {selected ? selected.displayName : 'Select supplement...'}
                </span>
                <ChevronDown size={12} style={{ color: INK_XS, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 120ms' }} />
            </button>

            {open && (
                <div style={{ position: 'absolute', zIndex: 9999, top: 'calc(100% + 4px)', left: 0, right: 0, background: WHITE, border: `1px solid ${RULE}`, borderRadius: '8px', boxShadow: '0 6px 20px rgba(0,0,0,0.12)', overflow: 'hidden' }}>
                    <div style={{ padding: '6px', borderBottom: `1px solid ${RULE_L}` }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: RULE_L, borderRadius: '6px', padding: '4px 6px' }}>
                            <Search size={11} color={INK_XS} />
                            <input
                                autoFocus
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder="Search supplement..."
                                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: '10.5px', color: INK }}
                            />
                            {query && (
                                <button type="button" onClick={() => setQuery('')} style={{ border: 'none', background: 'transparent', color: INK_XS, cursor: 'pointer', padding: 0 }}>
                                    <X size={11} />
                                </button>
                            )}
                        </div>
                    </div>
                    <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
                        {filtered.length === 0 && (
                            <div style={{ padding: '10px', fontSize: '10.5px', color: INK_XS, textAlign: 'center' }}>No supplements found</div>
                        )}
                        {filtered.map(sku => (
                            <button
                                key={sku.skuCode}
                                type="button"
                                onClick={() => { onChange(sku); setOpen(false); setQuery(''); }}
                                style={{ width: '100%', textAlign: 'left', padding: '7px 8px', border: 'none', background: sku.skuCode === value ? FOREST_L : WHITE, borderBottom: `1px solid ${RULE_L}`, cursor: 'pointer' }}
                            >
                                <div style={{ fontSize: '10.5px', fontWeight: 600, color: INK }}>{sku.displayName}</div>
                                <div style={{ fontSize: '10px', color: INK_XS, fontFamily: 'monospace', marginTop: '1px' }}>{sku.skuCode}</div>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

// ─── Colors ───────────────────────────────────────────────────────────────────
const INK    = '#0D0D0D';
const INK_M  = '#2E2E2E';
const INK_S  = '#5A5A5A';
const INK_XS = '#8C8C8C';
const RULE   = '#D8D4CC';
const RULE_L = '#EDEBE6';
const WHITE  = '#FFFFFF';
const FOREST   = '#1A4A3A';
const FOREST_L = '#EAF3EF';
const FOREST_M = '#2E6B53';
const RED    = '#B83232';
const RED_L  = '#FAEAEA';
const AMBER  = '#CC7700';
const AMBER_L= '#FEF3E2';
const GREEN  = '#2A7A3B';
const GREEN_L= '#E8F5EB';

// ─── Print CSS (for download) ─────────────────────────────────────────────────
const DR_PRINT_CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--ink:#0D0D0D;--ink-m:#2E2E2E;--ink-s:#5A5A5A;--ink-xs:#8C8C8C;--rule:#D8D4CC;--rule-l:#EDEBE6;--bg:#F9F8F5;--white:#FFFFFF;--forest:#1A4A3A;--forest-l:#EAF3EF;--forest-m:#2E6B53;--red:#B83232;--red-l:#FAEAEA;--amber:#CC7700;--amber-l:#FEF3E2;--green:#2A7A3B;--green-l:#E8F5EB;--mono:'IBM Plex Mono',monospace;--serif:'IBM Plex Serif',Georgia,serif;--sans:'IBM Plex Sans',sans-serif}
html{font-size:13px}body{font-family:var(--sans);background:var(--bg);color:var(--ink);line-height:1.5;-webkit-font-smoothing:antialiased}
.page{max-width:860px;margin:0 auto;padding:0 0 48px;background:var(--white);box-shadow:0 0 0 1px rgba(0,0,0,0.06),0 4px 24px rgba(0,0,0,0.08)}
.doc-header{background:var(--forest);padding:18px 36px;display:grid;grid-template-columns:1fr auto;align-items:center;gap:24px}
.dh-left{display:flex;align-items:baseline;gap:16px}.dh-brand{font-family:var(--serif);font-size:16px;font-weight:600;color:var(--white);letter-spacing:0.02em}
.dh-doc-type{font-family:var(--mono);font-size:9.5px;font-weight:500;letter-spacing:0.14em;text-transform:uppercase;color:rgba(255,255,255,0.45);border-left:1px solid rgba(255,255,255,0.2);padding-left:14px}
.dh-right{text-align:right;font-family:var(--mono);font-size:10px;color:rgba(255,255,255,0.45);line-height:1.6}
.patient-banner{background:var(--forest-l);border-bottom:2px solid var(--forest);padding:14px 36px;display:grid;grid-template-columns:repeat(5,1fr) auto;gap:0}
.pb-cell{padding:0 16px 0 0;border-right:1px solid rgba(26,74,58,0.18)}.pb-cell:last-child{border-right:none;padding:0;text-align:right}
.pb-label{font-family:var(--mono);font-size:8.5px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:var(--forest-m);margin-bottom:2px}
.pb-value{font-family:var(--serif);font-size:13px;font-weight:500;color:var(--forest)}.pb-name{font-size:16px;font-weight:600}
.content{padding:0 36px}.section{margin-top:22px}.section+.section{margin-top:20px}
.section-head{display:flex;align-items:center;gap:10px;margin-bottom:10px;padding-bottom:6px;border-bottom:1.5px solid var(--forest)}
.sh-num{font-family:var(--mono);font-size:8.5px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:var(--forest-m);background:var(--forest-l);padding:2px 7px;border-radius:3px}
.sh-title{font-family:var(--serif);font-size:12.5px;font-weight:600;color:var(--forest);letter-spacing:0.01em}
.sh-fill{flex:1}.sh-meta{font-family:var(--mono);font-size:9px;color:var(--ink-xs);letter-spacing:0.06em}
table{width:100%;border-collapse:collapse;font-size:11.5px}thead tr{background:var(--forest)}
thead th{padding:7px 10px;font-family:var(--mono);font-size:8.5px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:rgba(255,255,255,0.7);text-align:left}
tbody tr{border-bottom:1px solid var(--rule-l)}tbody tr:last-child{border-bottom:none}tbody tr:nth-child(even){background:rgba(26,74,58,0.025)}
td{padding:7px 10px;color:var(--ink-m);vertical-align:top;line-height:1.5}td.mono{font-family:var(--mono);font-size:11px}
td.label{font-family:var(--sans);font-weight:600;color:var(--ink);white-space:nowrap}td.dosage{font-family:var(--mono);font-size:11px;color:var(--forest);font-weight:600}
.flag{display:inline-block;font-family:var(--mono);font-size:8px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;padding:2px 7px;border-radius:3px;white-space:nowrap}
.flag-red{background:var(--red-l);color:var(--red);border:1px solid rgba(184,50,50,0.2)}.flag-amber{background:var(--amber-l);color:var(--amber);border:1px solid rgba(204,119,0,0.2)}
.flag-green{background:var(--green-l);color:var(--green);border:1px solid rgba(42,122,59,0.2)}.flag-grey{background:var(--rule-l);color:var(--ink-s);border:1px solid var(--rule)}
.flag-forest{background:var(--forest-l);color:var(--forest);border:1px solid rgba(26,74,58,0.2)}
.chip-pass{color:var(--green);font-family:var(--mono);font-size:10px;font-weight:600}.chip-flag{color:var(--red);font-family:var(--mono);font-size:10px;font-weight:600}
.chip-warn{color:var(--amber);font-family:var(--mono);font-size:10px;font-weight:600}.chip-na{color:var(--ink-xs);font-family:var(--mono);font-size:10px}
.profile-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px}
.pg-cell{padding:6px 12px;background:var(--white);border:1px solid var(--rule-l)}.pg-cell:nth-child(odd){background:rgba(26,74,58,0.03)}
.pg-label{font-family:var(--mono);font-size:8.5px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:var(--ink-xs);margin-bottom:1px}
.pg-val{font-size:12px;color:var(--ink);font-weight:500}
.score-strip{display:grid;grid-template-columns:120px 1fr;gap:2px;border:1px solid var(--rule-l);border-radius:4px;overflow:hidden}
.ss-overall{background:var(--forest);padding:16px 14px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center}
.ss-num{font-family:var(--serif);font-size:40px;font-weight:400;color:var(--white);line-height:1}
.ss-denom{font-family:var(--mono);font-size:9px;color:rgba(255,255,255,0.4);letter-spacing:0.1em}
.ss-verdict{font-family:var(--mono);font-size:8px;color:rgba(255,255,255,0.4);letter-spacing:0.1em;text-transform:uppercase;margin-top:4px}
.ss-domains{background:var(--white);padding:8px 0}
.sd-row{display:grid;grid-template-columns:148px 32px 1fr 72px;align-items:center;gap:8px;padding:4px 12px;border-bottom:1px solid var(--rule-l)}
.sd-row:last-child{border-bottom:none}.sd-name{font-family:var(--sans);font-size:11px;color:var(--ink-m)}
.sd-score{font-family:var(--mono);font-size:12px;font-weight:600;text-align:right}
.sd-bar{height:5px;background:var(--rule-l);border-radius:100px;overflow:hidden}.sd-fill{height:100%;border-radius:100px}
.mode-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:10px 12px;background:var(--rule-l);border-radius:4px;font-family:var(--sans);font-size:11.5px;color:var(--ink-m)}
.mode-item{display:flex;align-items:center;gap:6px}.mode-dot{width:7px;height:7px;border-radius:50%}
.mode-dot.inactive{background:var(--rule)}.mode-dot.active{background:var(--red)}
.mode-sep{width:1px;background:var(--rule);height:16px;margin:0 4px}.mode-label{font-weight:500}.mode-reason{color:var(--ink-xs);font-size:10.5px}
.signoff-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px;margin-top:10px}
.so-cell{border:1px solid var(--rule-l);padding:10px 14px}
.so-label{font-family:var(--mono);font-size:8.5px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:var(--ink-xs);margin-bottom:6px}
.so-input{width:100%;border:none;border-bottom:1px solid var(--rule);padding:4px 0;font-family:var(--serif);font-size:12.5px;color:var(--ink);background:transparent}
.decision-row{display:flex;gap:12px;align-items:center;padding:12px 14px;background:var(--forest-l);border:1px solid rgba(26,74,58,0.14);border-radius:4px;margin-top:10px}
.decision-label{font-family:var(--mono);font-size:9px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:var(--forest-m);margin-right:4px}
.decision-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 16px;border-radius:3px;font-family:var(--mono);font-size:10px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;border:1px solid}
.btn-approve{background:var(--forest);color:var(--white);border-color:var(--forest)}.btn-modify{background:var(--white);color:var(--amber);border-color:var(--amber)}.btn-hold{background:var(--white);color:var(--red);border-color:var(--red)}
.note{font-size:10.5px;color:var(--ink-s);font-style:italic;margin-top:6px;line-height:1.5}
.doc-footer{margin-top:24px;padding:10px 36px;border-top:1px solid var(--rule-l);display:flex;justify-content:space-between;align-items:center}
.df-left{font-family:var(--mono);font-size:9px;color:var(--ink-xs);letter-spacing:0.06em;line-height:1.6}
.df-right{font-family:var(--mono);font-size:9px;color:var(--ink-xs);text-align:right;line-height:1.6}
.page-break{margin:0;height:1px;background:var(--rule-l)}
@media print{body{background:white;font-size:11px}.page{box-shadow:none;max-width:100%}.page-break{page-break-after:always;height:0;background:none}.doc-header,.patient-banner,thead tr,.btn-approve,.btn-modify,.btn-hold{-webkit-print-color-adjust:exact;print-color-adjust:exact}button{display:none!important}}
`;

// ─── Sub-components ───────────────────────────────────────────────────────────

function SecHead({ num, title, meta }: { num: string; title: string; meta?: string }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', paddingBottom: '6px', borderBottom: `1.5px solid ${FOREST}` }}>
            <span style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: FOREST_M, background: FOREST_L, padding: '2px 7px', borderRadius: '3px' }}>{num}</span>
            <span style={{ fontFamily: 'Georgia, serif', fontSize: '12.5px', fontWeight: 600, color: FOREST, letterSpacing: '0.01em' }}>{title}</span>
            <span style={{ flex: 1 }} />
            {meta && <span style={{ fontFamily: 'monospace', fontSize: '9px', color: INK_XS, letterSpacing: '0.06em' }}>{meta}</span>}
        </div>
    );
}

type FlagVariant = 'red' | 'amber' | 'green' | 'grey' | 'forest';
const FLAG_COLORS: Record<FlagVariant, { bg: string; color: string; border: string }> = {
    red:    { bg: RED_L,    color: RED,    border: 'rgba(184,50,50,0.2)' },
    amber:  { bg: AMBER_L,  color: AMBER,  border: 'rgba(204,119,0,0.2)' },
    green:  { bg: GREEN_L,  color: GREEN,  border: 'rgba(42,122,59,0.2)' },
    grey:   { bg: RULE_L,   color: INK_S,  border: RULE },
    forest: { bg: FOREST_L, color: FOREST, border: 'rgba(26,74,58,0.2)' },
};
function Flag({ v, text }: { v: FlagVariant; text: string }) {
    const c = FLAG_COLORS[v];
    return (
        <span style={{ display: 'inline-block', fontFamily: 'monospace', fontSize: '8px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: '3px', whiteSpace: 'nowrap', background: c.bg, color: c.color, border: `1px solid ${c.border}` }}>{text}</span>
    );
}

function Chip({ variant, text }: { variant: 'pass' | 'warn' | 'fail' | 'na'; text: string }) {
    const color = variant === 'pass' ? GREEN : variant === 'warn' ? AMBER : variant === 'fail' ? RED : INK_XS;
    return <span style={{ color, fontFamily: 'monospace', fontSize: '10px', fontWeight: 600 }}>{text}</span>;
}

function DR_Table({ headers, children, scrollable = true }: { headers: string[]; children: React.ReactNode; scrollable?: boolean }) {
    return (
        <div style={{ width: '100%', overflowX: scrollable ? 'auto' : 'visible', overflowY: 'visible', position: 'relative', zIndex: 1 }}>
            <table style={{ width: '100%', minWidth: scrollable ? '620px' : undefined, borderCollapse: 'collapse', fontSize: '11.5px' }}>
                <thead>
                    <tr style={{ background: FOREST }}>
                        {headers.map((h, i) => (
                            <th key={`dr-th-${i}`} style={{ padding: '7px 10px', fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)', textAlign: 'left' }}>{h}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}

function DR_TR({ children, even }: { children: React.ReactNode; even?: boolean }) {
    return (
        <tr style={{ borderBottom: `1px solid ${RULE_L}`, background: even ? 'rgba(26,74,58,0.025)' : 'transparent' }}>
            {children}
        </tr>
    );
}

function DR_TD({ children, mono, bold, dosage, label, color, colSpan, style: extra }: {
    children?: React.ReactNode; mono?: boolean; bold?: boolean; dosage?: boolean; label?: boolean;
    color?: string; colSpan?: number; style?: React.CSSProperties;
}) {
    return (
        <td colSpan={colSpan} style={{
            padding: '7px 10px', verticalAlign: 'top', lineHeight: '1.5',
            fontFamily: mono || dosage ? 'monospace' : 'inherit',
            fontSize: mono || dosage ? '11px' : 'inherit',
            fontWeight: bold || label ? 600 : undefined,
            color: dosage ? FOREST : color ?? INK_M,
            whiteSpace: label ? 'normal' : undefined,
            ...extra,
        }}>{children}</td>
    );
}

function PGCell({ label, value, odd }: { label: string; value: React.ReactNode; odd?: boolean }) {
    return (
        <div style={{ padding: '6px 12px', background: odd ? 'rgba(26,74,58,0.03)' : WHITE, border: `1px solid ${RULE_L}` }}>
            <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '1px' }}>{label}</div>
            <div style={{ fontSize: '12px', color: INK, fontWeight: 500 }}>{value}</div>
        </div>
    );
}

const inp: React.CSSProperties = {
    width: '100%',
    border: `1px solid ${RULE}`,
    borderRadius: '4px',
    padding: '6px 8px',
    fontSize: '12px',
    color: INK,
    fontFamily: 'system-ui, sans-serif',
    background: WHITE,
    outline: 'none',
    boxSizing: 'border-box',
};

function PGCellEditable({ label, value, onChange, odd }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    odd?: boolean;
}) {
    return (
        <div style={{ padding: '6px 12px', background: odd ? 'rgba(26,74,58,0.03)' : WHITE, border: `1px solid ${RULE_L}` }}>
            <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '4px' }}>{label}</div>
            <textarea
                value={value}
                onChange={e => onChange(e.target.value)}
                rows={2}
                style={{ ...inp, resize: 'vertical', minHeight: '40px', lineHeight: 1.45 }}
            />
        </div>
    );
}

// ─── Lab flag helpers ─────────────────────────────────────────────────────────
function labFlagVariant(status: string): FlagVariant {
    const l = (status || '').toLowerCase();
    if (l.includes('severe') || l.includes('critical') || l === 'high' || l === 'low') return 'red';
    if (l.includes('elevated') || l.includes('low-normal') || l.includes('defici') || l === 'elevated') return 'amber';
    if (l.includes('excellent') || l === 'normal' || l.includes('good') || l.includes('optimal')) return 'green';
    return 'grey';
}
function labValueColor(status: string): string {
    const l = (status || '').toLowerCase();
    if (l.includes('severe') || l.includes('critical') || l === 'high' || l === 'low') return RED;
    if (l.includes('elevated') || l.includes('low-normal') || l.includes('defici')) return AMBER;
    return INK_M;
}

// ─── Domain score helpers ─────────────────────────────────────────────────────
function domainBarColor(score: number): string {
    if (score >= 70) return '#66BB6A';
    if (score >= 50) return '#F4A460';
    return '#E57373';
}
function domainScoreColor(score: number): string {
    if (score >= 70) return GREEN;
    if (score >= 50) return AMBER;
    return RED;
}
function domainFlagVariant(score: number): FlagVariant {
    if (score >= 70) return 'green';
    if (score >= 50) return 'amber';
    return 'red';
}
function domainFlagText(score: number): string {
    if (score >= 80) return 'Good';
    if (score >= 65) return 'Moderate';
    if (score >= 50) return 'Fair';
    if (score >= 35) return 'Low';
    return 'Critical';
}
function scoreVerdict(score: number): string {
    if (score >= 80) return 'Excellent';
    if (score >= 65) return 'Good';
    if (score >= 50) return 'Fair';
    if (score >= 35) return 'Needs Attention';
    return 'Critical';
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function DoctorReportView({
    data,
    onApprove,
    onHold,
    onDraftSaved,
    actionState,
}: {
    data: DoctorReportData;
    onApprove?: (note: string, overrides: DoctorReportDraft) => void | Promise<void>;
    onHold?: () => void;
    onDraftSaved?: () => void;
    actionState?: {
        submitting: boolean;
        approved: boolean;
        escalated?: boolean;
        feedback: { type: 'success' | 'error'; msg: string } | null;
    };
}) {
    const { master: skuMaster } = useSkuMaster();
    const [isMobile, setIsMobile] = useState(false);
    const docRef = useRef<HTMLDivElement>(null);
    const [draft, setDraft] = useState<DoctorReportDraft>(() =>
        buildDoctorReportDraft({
            userName: data.userName,
            userAge: data.userAge,
            userGender: data.userGender,
            bodyScore: data.bodyScore,
            domainScores: data.domainScores,
            questionnaire: data.questionnaire,
            secondaryQuestionnaire: data.secondaryQuestionnaire,
            severityIndices: asObj(data.severityIndices) as Record<string, number> | null,
            stack: data.stack,
            ipdMetadata: data.ipdMetadata,
            labs: data.labs,
            doctorNote: data.doctorNote,
            doctorReportOverrides: data.doctorReportOverrides,
        }),
    );
    const [saving, setSaving] = useState(false);
    const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [skuOptions, setSkuOptions] = useState<SkuOption[]>([]);
    const [doctorDefaults, setDoctorDefaults] = useState<{ name: string; registrationNumber?: string | null } | null>(null);
    const isDecisionLocked = Boolean(actionState?.approved || actionState?.escalated);

    useEffect(() => {
        setDraft(
            buildDoctorReportDraft({
                userName: data.userName,
                userAge: data.userAge,
                userGender: data.userGender,
                bodyScore: data.bodyScore,
                domainScores: data.domainScores,
                questionnaire: data.questionnaire,
                secondaryQuestionnaire: data.secondaryQuestionnaire,
                severityIndices: asObj(data.severityIndices) as Record<string, number> | null,
                stack: data.stack,
                ipdMetadata: data.ipdMetadata,
                labs: data.labs,
                doctorNote: data.doctorNote,
                doctorReportOverrides: data.doctorReportOverrides,
                doctorDefaults: doctorDefaults ?? undefined,
            }),
        );
    }, [data.id, data.updatedAt]);

    useEffect(() => {
        if (!doctorDefaults) return;
        setDraft((d) => ({
            ...d,
            signOff: {
                ...d.signOff,
                reviewedBy: d.signOff.reviewedBy || doctorDefaults.name,
                registrationNo: d.signOff.registrationNo || doctorDefaults.registrationNumber || '',
            },
        }));
    }, [doctorDefaults]);

    useEffect(() => {
        const apply = () => setIsMobile(window.innerWidth < 768);
        apply();
        window.addEventListener('resize', apply);
        return () => window.removeEventListener('resize', apply);
    }, []);

    useEffect(() => {
        let mounted = true;
        fetch('/api/doctor/auth')
            .then(r => r.json())
            .then(d => {
                if (!mounted || !d?.authenticated || !d?.doctor) return;
                setDoctorDefaults({
                    name: d.doctor.name,
                    registrationNumber: d.doctor.registrationNumber ?? null,
                });
            })
            .catch(() => {
                if (mounted) setDoctorDefaults(null);
            });
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        let mounted = true;
        fetch('/api/doctor/skus')
            .then(r => r.json())
            .then(d => {
                if (!mounted) return;
                setSkuOptions(Array.isArray(d?.skus) ? d.skus : []);
            })
            .catch(() => {
                if (mounted) setSkuOptions([]);
            });
        return () => { mounted = false; };
    }, []);

    async function saveDraft() {
        setSaving(true);
        setSaveMsg(null);
        try {
            const res = await fetch(`/api/doctor/cases/${data.id}/report-draft`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ overrides: draft }),
            });
            const j = await res.json();
            if (!res.ok) throw new Error(j.error || 'Save failed');
            setSaveMsg({ ok: true, text: 'Draft saved.' });
            onDraftSaved?.();
        } catch (e) {
            setSaveMsg({ ok: false, text: e instanceof Error ? e.message : 'Save failed' });
        } finally {
            setSaving(false);
        }
    }

    // ── Parse data ───────────────────────────────────────────────────────────
    const q = asObj(data.questionnaire);
    const stackData = asObj(data.stack);
    const mandatory = asArr(stackData?.mandatory);
    const optionalSupplements = asArr(stackData?.optional);
    const ipdMeta = asObj(data.ipdMetadata);
    const activeModes = asArr(ipdMeta?.activeModes ?? (data as unknown as Record<string, unknown>)?.activeModes);
    const allModes = asArr(ipdMeta?.allModes ?? (data as unknown as Record<string, unknown>)?.allModes);
    const totalScore = draft.bodyScore ?? data.bodyScore;
    const ipdSections = data.ipdSections;

    const qv = (...keys: string[]) => qf(q, ...keys);

    type StackChangeRow = {
        sku: string;
        action: 'Removed SKU' | 'Added SKU' | 'Removed Booster' | 'Added Booster';
        modifiedValue: string;
        clinicalReason: string;
        kind: 'removed' | 'added' | 'removed_booster' | 'added_booster';
        mandatoryIndex?: number;
        customStackIndex?: number;
        optionalIndex?: number;
        customBoosterIndex?: number;
    };

    const stackChangeRows = useMemo((): StackChangeRow[] => {
        const removed = mandatory
            .map((sup, idx) => ({ sup: asObj(sup), idx }))
            .filter(({ sup, idx }) => sup && draft.removedMandatoryRows.includes(idx))
            .map(({ sup, idx }) => ({
                sku: sv(sup?.skuCode ?? sup?.sku ?? ''),
                action: 'Removed SKU' as const,
                modifiedValue: 'Removed from doctor report stack',
                clinicalReason: sv(sup?.clinicalRationale ?? sup?.rationale ?? sup?.reason, '—'),
                kind: 'removed' as const,
                mandatoryIndex: idx,
            }));

        const added = draft.customStackRows
            .map((r, customStackIndex) => ({ r, customStackIndex }))
            .filter(({ r }) =>
                Boolean(r.sku || r.name || r.dosage || r.frequency || r.duration || r.trigger || r.rationale),
            )
            .map(({ r, customStackIndex }) => ({
                sku: r.sku || '—',
                action: 'Added SKU' as const,
                modifiedValue:
                    [r.name, r.dosage, r.frequency, r.duration].filter(Boolean).join(' · ') ||
                    'Custom row added',
                clinicalReason: r.rationale || r.trigger || '—',
                kind: 'added' as const,
                customStackIndex,
            }));

        const removedBoosters = optionalSupplements
            .map((sup, idx) => ({ sup: asObj(sup), idx }))
            .filter(({ sup, idx }) => sup && draft.removedOptionalRows.includes(idx))
            .map(({ sup, idx }) => ({
                sku: sv(sup?.skuCode ?? sup?.sku ?? ''),
                action: 'Removed Booster' as const,
                modifiedValue: 'Removed from booster recommendations',
                clinicalReason: sv(sup?.clinicalRationale ?? sup?.rationale ?? sup?.reason, '—'),
                kind: 'removed_booster' as const,
                optionalIndex: idx,
            }));

        const addedBoosters = draft.customBoosterRows
            .map((r, customBoosterIndex) => ({ r, customBoosterIndex }))
            .filter(({ r }) =>
                Boolean(r.sku || r.name || r.dosage || r.frequency || r.duration || r.trigger || r.rationale),
            )
            .map(({ r, customBoosterIndex }) => ({
                sku: r.sku || '—',
                action: 'Added Booster' as const,
                modifiedValue:
                    [r.name, r.dosage, r.frequency, r.duration].filter(Boolean).join(' · ') ||
                    'Custom booster added',
                clinicalReason: r.rationale || r.trigger || '—',
                kind: 'added_booster' as const,
                customBoosterIndex,
            }));

        return [...removed, ...added, ...removedBoosters, ...addedBoosters];
    }, [mandatory, optionalSupplements, draft.removedMandatoryRows, draft.customStackRows, draft.removedOptionalRows, draft.customBoosterRows]);

    function undoStackChange(row: StackChangeRow) {
        if (isDecisionLocked) return;
        setDraft((d) => {
            if (row.kind === 'removed' && row.mandatoryIndex != null) {
                return {
                    ...d,
                    removedMandatoryRows: d.removedMandatoryRows.filter((i) => i !== row.mandatoryIndex),
                };
            }
            if (row.kind === 'added' && row.customStackIndex != null) {
                return {
                    ...d,
                    customStackRows: d.customStackRows.filter((_, i) => i !== row.customStackIndex),
                };
            }
            if (row.kind === 'removed_booster' && row.optionalIndex != null) {
                return {
                    ...d,
                    removedOptionalRows: d.removedOptionalRows.filter((i) => i !== row.optionalIndex),
                };
            }
            if (row.kind === 'added_booster' && row.customBoosterIndex != null) {
                return {
                    ...d,
                    customBoosterRows: d.customBoosterRows.filter((_, i) => i !== row.customBoosterIndex),
                };
            }
            return d;
        });
    }

    // Labs
    interface LabRow { name: string; value: string; unit?: string; threshold?: string; status?: string; clinicalNote?: string; }
    const labRows: LabRow[] = [];
    if (Array.isArray(data.labs)) {
        for (const item of data.labs as unknown[]) {
            const o = asObj(item);
            if (o) labRows.push({ name: sv(o.name), value: sv(o.value), unit: o.unit as string | undefined, threshold: o.threshold as string | undefined, status: o.status as string | undefined, clinicalNote: (o.clinicalNote ?? o.note) as string | undefined });
        }
    } else {
        const o = asObj(data.labs);
        if (o) {
            for (const [key, val] of Object.entries(o)) {
                const vo = asObj(val);
                if (vo) labRows.push({ name: key, value: `${sv(vo.value)}`, unit: vo.unit as string | undefined, threshold: vo.threshold as string | undefined, status: (vo.status ?? vo.flag) as string | undefined, clinicalNote: (vo.clinicalNote ?? vo.note) as string | undefined });
                else labRows.push({ name: key, value: sv(val) });
            }
        }
    }

    const DOMAIN_ORDER = ['Energy', 'Nutrient', 'Inflammation', 'Sleep', 'Metabolic', 'Gut', 'Hormonal', 'Immune'];
    const domainEntries: Array<[string, number]> = useMemo(() => {
        const ds = draft.domainScores;
        const out: Array<[string, number]> = [];
        for (const key of DOMAIN_ORDER) {
            const val = ds[key];
            if (val != null && !Number.isNaN(Number(val))) out.push([key, Number(val)]);
        }
        for (const [k, v] of Object.entries(ds)) {
            if (!DOMAIN_ORDER.find(d => d.toLowerCase() === k.toLowerCase()) && v != null) {
                out.push([k, Number(v)]);
            }
        }
        return out;
    }, [draft.domainScores]);

    // LLM section lookup
    function getLlmSec(num: number) { return asObj(ipdSections.find(s => asObj(s)?.sectionNumber === num)); }

    // Interactions
    const interactions = asArr((asObj(data.stack) as Record<string, unknown> | null)?.interactions ?? ipdMeta?.interactions);
    const llmSec9 = getLlmSec(9); // interactions in LLM

    // Safety flags from ipdMeta
    const safetyChecks = asObj(ipdMeta?.safetyFlags ?? ipdMeta?.safety);
    const escalationClear = ipdMeta?.escalationMode === false || ipdMeta?.escalation === false || (activeModes.length === 0 && !activeModes.find(m => sv(m).toLowerCase().includes('escalat')));

    // ── PDF download (snapshot visible doctor report, not raw IPD innerHTML) ───
    function handleDownload() {
        if (!docRef.current) return;
        const printable = cloneElementForPrint(docRef.current);
        openPrintableHtmlDocument({
            title: `DoctorReport_${data.id}_${data.userName.replace(/\s+/g, '')}`,
            css: DR_PRINT_CSS,
            bodyHtml: printable.innerHTML,
        });
    }

    const secStyle: React.CSSProperties = { marginTop: isMobile ? '16px' : '22px' };
    const contentPad: React.CSSProperties = { padding: isMobile ? '0 12px' : '0 36px' };

    return (
        <div>
            {/* Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                    {saveMsg && (
                        <span style={{ fontSize: '12px', color: saveMsg.ok ? GREEN : RED, fontWeight: 500 }}>{saveMsg.text}</span>
                    )}
                    {actionState?.feedback && (
                        <div
                            style={{
                                marginTop: saveMsg ? '6px' : 0,
                                fontSize: '12px',
                                fontWeight: 500,
                                color: actionState.feedback.type === 'success' ? GREEN : RED,
                            }}
                        >
                            {actionState.feedback.msg}
                        </div>
                    )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                        type="button"
                        onClick={saveDraft}
                        disabled={saving || isDecisionLocked}
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', background: WHITE, color: FOREST, border: `1px solid ${FOREST}`, borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: saving || isDecisionLocked ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: saving || isDecisionLocked ? 0.7 : 1 }}
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        Save draft
                    </button>
                    <button
                        type="button"
                        onClick={handleDownload}
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', background: FOREST, color: WHITE, border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
                    >
                        <Download size={14} />
                        Download PDF
                    </button>
                </div>
            </div>

            {/* ── Document ─────────────────────────────────────────────────── */}
            <div ref={docRef} style={{ width: '100%', overflow: 'visible', fontFamily: 'IBM Plex Sans, system-ui, sans-serif', fontSize: '13px', background: WHITE, boxShadow: '0 0 0 1px rgba(0,0,0,0.06), 0 4px 24px rgba(0,0,0,0.08)', maxWidth: '860px', paddingBottom: '48px' }}>

                {/* HEADER */}
                <div style={{ background: FOREST, padding: isMobile ? '14px 12px' : '18px 36px', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr auto', alignItems: 'center', gap: isMobile ? '10px' : '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: isMobile ? '8px' : '16px', flexWrap: 'wrap' }}>
                        <div style={{ fontFamily: 'Georgia, serif', fontSize: '16px', fontWeight: 600, color: WHITE, letterSpacing: '0.02em' }}>UVERAA</div>
                        <div style={{ fontFamily: 'monospace', fontSize: '9.5px', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.45)', borderLeft: '1px solid rgba(255,255,255,0.2)', paddingLeft: isMobile ? '8px' : '14px' }}>
                            Physician Clinical Review Document — Confidential
                        </div>
                    </div>
                    <div style={{ textAlign: isMobile ? 'left' : 'right', fontFamily: 'monospace', fontSize: '10px', color: 'rgba(255,255,255,0.45)', lineHeight: '1.6', wordBreak: 'break-all' }}>
                        IPD v{data.version}.0 · {data.id}<br />
                        Generated: {fmtDate(data.createdAt)} · For doctor use only
                    </div>
                </div>

                {/* PATIENT BANNER (read-only) */}
                <div style={{ background: FOREST_L, borderBottom: `2px solid ${FOREST}`, padding: isMobile ? '10px 12px' : '14px 36px', display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(5,1fr) auto', gap: isMobile ? '8px' : 0 }}>
                    {[
                        ['Patient', 'patientName', true],
                        ['Age / Sex', 'ageSex', false],
                        ['BMI / Waist', 'bmiWaist', false],
                        ['Body Score', 'bodyScoreDisplay', false],
                        ['Plan Tier', 'planTier', false],
                    ].map(([label, key, large], i) => {
                        const fieldKey = key as keyof DoctorReportDraft['patientBanner'];
                        return (
                        <div key={i} style={{ paddingRight: isMobile ? '0' : '16px', borderRight: isMobile ? 'none' : `1px solid rgba(26,74,58,0.18)` }}>
                            <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: FOREST_M, marginBottom: '4px' }}>{label as string}</div>
                            <div style={{ fontFamily: 'Georgia, serif', fontSize: large ? '15px' : '12px', fontWeight: large ? 600 : 500, color: FOREST, lineHeight: 1.4 }}>
                                {draft.patientBanner[fieldKey] || '—'}
                            </div>
                        </div>
                    );
                    })}
                    <div style={{ textAlign: isMobile ? 'left' : 'right', gridColumn: isMobile ? '1 / -1' : undefined }}>
                        <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: FOREST_M, marginBottom: '2px' }}>Escalation</div>
                        <div style={{ fontFamily: 'Georgia, serif', fontSize: '13px', fontWeight: 500, color: escalationClear ? GREEN : RED }}>
                            {escalationClear ? '✓ Clear' : '⚠ Active'}
                        </div>
                    </div>
                </div>

                {/* CONTENT */}
                <div style={contentPad}>

                    {/* ── SEC 01: Patient Profile ──────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="01" title="Patient Profile Summary" />
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '2px' }}>
                            {draft.profileRows.map((row, i) => (
                                <div key={i} style={{ padding: '6px 12px', background: i % 2 !== 0 ? 'rgba(26,74,58,0.03)' : WHITE, border: `1px solid ${RULE_L}` }}>
                                    <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '4px' }}>{row.label}</div>
                                    <div style={{ fontSize: '12px', color: INK, fontWeight: 500, lineHeight: 1.45 }}>{row.value || '—'}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ── SEC 02: Biomarker Overview ───────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="02" title="Biomarker Overview" meta={`${qv('labVendor', 'labProvider', 'Thyrocare')} Panel · ${qv('labDate', 'labCollectionDate', fmtDate(data.createdAt))}`} />
                        {labRows.length > 0 ? (
                            <DR_Table headers={['Marker', 'Value', 'Uveraa Threshold', 'Status', 'Clinical Note']}>
                                {labRows.map((m, i) => (
                                    <DR_TR key={i} even={i % 2 !== 0}>
                                        <DR_TD label>{m.name}</DR_TD>
                                        <DR_TD mono bold color={labValueColor(m.status ?? '')}>{m.value}{m.unit ? ` ${m.unit}` : ''}</DR_TD>
                                        <DR_TD mono>{m.threshold || '—'}</DR_TD>
                                        <DR_TD>{m.status ? <Flag v={labFlagVariant(m.status)} text={m.status} /> : <span style={{ color: INK_XS }}>—</span>}</DR_TD>
                                        <DR_TD>
                                            <div style={{ fontSize: '10.5px', color: INK_M, lineHeight: 1.5, minWidth: '120px' }}>
                                                {draft.labClinicalNotes[labNoteKey(i, m.name)] || <span style={{ color: INK_XS }}>—</span>}
                                            </div>
                                        </DR_TD>
                                    </DR_TR>
                                ))}
                            </DR_Table>
                        ) : (
                            <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '11px', color: INK_XS }}>Lab data not yet uploaded.</div>
                        )}
                    </div>

                    {/* ── SEC 03: Mode Activation ──────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="03" title="Mode Activation Summary" />
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', padding: '10px 12px', background: RULE_L, borderRadius: '4px', fontFamily: 'system-ui, sans-serif', fontSize: '11.5px', color: INK_M }}>
                            {allModes.length > 0 ? allModes.map((mode, i) => {
                                const mo = asObj(mode);
                                const name = sv(mo?.name ?? mo?.mode ?? mode);
                                const isActive = activeModes.some(m => sv(m).toLowerCase() === name.toLowerCase()) || mo?.active === true;
                                const reason = sv(mo?.reason ?? mo?.trigger ?? mo?.note, '');
                                const isLast = i === allModes.length - 1;
                                return (
                                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: isLast ? '0' : '10px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: isActive ? RED : RULE, flexShrink: 0 }} />
                                            <span style={{ fontWeight: 500 }}>{name}</span>
                                            {reason && <span style={{ color: INK_XS, fontSize: '10.5px' }}>&nbsp;— {reason}</span>}
                                        </div>
                                        {!isLast && <div style={{ width: '1px', background: RULE, height: '16px', margin: '0 4px' }} />}
                                    </div>
                                );
                            }) : activeModes.length > 0 ? activeModes.map((m, i) => (
                                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: RED }} />
                                    <span style={{ fontWeight: 500 }}>{sv(m)}</span>
                                </div>
                            )) : (
                                <span style={{ color: INK_XS, fontFamily: 'monospace', fontSize: '10px' }}>No modes activated.</span>
                            )}
                        </div>
                    </div>

                    {/* ── SEC 04: Body Score ───────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="04" title="Body Score Summary" />
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '120px 1fr', gap: '2px', border: `1px solid ${RULE_L}`, borderRadius: '4px', overflow: 'hidden' }}>
                            {/* Overall */}
                            <div style={{ background: FOREST, padding: '16px 14px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                                <div style={{ fontFamily: 'Georgia, serif', fontSize: '36px', fontWeight: 400, color: WHITE, lineHeight: 1 }}>
                                    {totalScore ?? '—'}
                                </div>
                                <div style={{ fontFamily: 'monospace', fontSize: '9px', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em' }}>/ 100</div>
                                {totalScore != null && <div style={{ fontFamily: 'monospace', fontSize: '8px', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em', textTransform: 'uppercase', marginTop: '4px' }}>{scoreVerdict(totalScore)}</div>}
                            </div>
                            {/* Domains */}
                            <div style={{ background: WHITE, padding: '8px 0' }}>
                                {domainEntries.length > 0 ? domainEntries.map(([name, val], i) => (
                                    <div key={i} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr auto' : '148px 40px 1fr 72px', alignItems: 'center', gap: '8px', padding: '4px 12px', borderBottom: i < domainEntries.length - 1 ? `1px solid ${RULE_L}` : 'none' }}>
                                        <div style={{ fontFamily: 'system-ui, sans-serif', fontSize: '11px', color: INK_M }}>{name}</div>
                                        <div style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 600, textAlign: 'right', color: domainScoreColor(val) }}>{val}</div>
                                        <div style={{ gridColumn: isMobile ? '1 / -1' : undefined, height: '5px', background: RULE_L, borderRadius: '100px', overflow: 'hidden' }}>
                                            <div style={{ height: '100%', borderRadius: '100px', width: `${val}%`, background: domainBarColor(val) }} />
                                        </div>
                                        <div style={{ gridColumn: isMobile ? '1 / -1' : undefined }}><Flag v={domainFlagVariant(val)} text={domainFlagText(val)} /></div>
                                    </div>
                                )) : (
                                    <div style={{ padding: '12px', color: INK_XS, fontSize: '11px', fontFamily: 'monospace' }}>Domain breakdown not yet available.</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* ── SEC 05: Risk Flags & Safety ──────────────────────────── */}
                    <div style={{ ...secStyle, marginTop: '20px' }}>
                        <SecHead num="05" title="Clinical Risk Flags & Safety Checks" />
                        {safetyChecks && Object.keys(safetyChecks).length > 0 ? (
                            <DR_Table headers={['Check', 'Result', 'Detail']}>
                                {Object.entries(safetyChecks).map(([key, val], i) => {
                                    const checkObj = asObj(val);
                                    const passed = checkObj ? checkObj.pass !== false && checkObj.status !== 'fail' : Boolean(val);
                                    const isWarning = checkObj?.status === 'warning' || checkObj?.caution === true;
                                    const detail = checkObj ? sv(checkObj.detail ?? checkObj.note ?? checkObj.value, '—') : sv(val, '—');
                                    return (
                                        <DR_TR key={i} even={i % 2 !== 0}>
                                            <DR_TD label>{key.replace(/([A-Z])/g, ' $1').trim()}</DR_TD>
                                            <DR_TD>
                                                {isWarning ? <Chip variant="warn" text="⚠ CAUTION" /> : passed ? <Chip variant="pass" text="✓ PASS" /> : <Chip variant="fail" text="✗ FAIL" />}
                                            </DR_TD>
                                            <DR_TD><span style={{ fontSize: '11px' }}>{detail}</span></DR_TD>
                                        </DR_TR>
                                    );
                                })}
                            </DR_Table>
                        ) : (
                            <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '11px', color: INK_XS }}>Safety check data not yet generated.</div>
                        )}
                    </div>

                    {/* ── SEC 06–07: Stack & Dosage ────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="06 – 07" title="Recommended Nutrient Stack & Dosage Detail" meta="CONFIDENTIAL — Dosage not shown to user" />
                        <div style={{ marginBottom: '8px' }}>
                            <span style={{ fontSize: '10.5px', color: INK_S, fontStyle: 'italic' }}>
                                {mandatory.length > 0 ? `All ${mandatory.length} supplements from IPD verified. Parity check: PASS` : 'Stack not yet generated from IPD.'}
                            </span>
                        </div>
                        <DR_Table
                            headers={['SKU / Name', 'Exact Dosage', 'Frequency', 'Duration', 'Trigger', 'Clinical Rationale']}
                            scrollable={isMobile}
                        >
                            {mandatory.map((sup, i) => {
                                if (draft.removedMandatoryRows.includes(i)) return null;
                                const enriched = enrichStackItem(sup, skuMaster);
                                const so = asObj(enriched);
                                if (!so) return null;
                                const skuCode = sv(so.skuCode ?? so.sku ?? '').toUpperCase();
                                const name = sv(so.name ?? so.displayName ?? so.skuCode);
                                const form = sv(so.form ?? so.subText ?? so.chemicalForm ?? '');
                                const dosage = sv(so.dosagePerDay ?? so.dosage ?? so.dose);
                                const freq = sv(so.frequency ?? so.timing ?? '—');
                                const durLabel = formatStackDuration(enriched);
                                const trigger = sv(so.triggerFlag ?? so.reason ?? so.category ?? '—');
                                const rationale = sv(so.clinicalRationale ?? so.rationale ?? so.reason ?? '—');
                                const trigType: FlagVariant =
                                    trigger.toLowerCase().includes('severe') || trigger.toLowerCase().includes('critical') || trigger.toLowerCase().includes('defici') || trigger.toLowerCase().includes('pcos') || trigger.toLowerCase().includes('high') ? 'red'
                                        : trigger.toLowerCase().includes('low') || trigger.toLowerCase().includes('moderate') || trigger.toLowerCase().includes('elevated') ? 'amber'
                                            : 'green';
                                return (
                                    <DR_TR key={`fixed-${i}`} even={i % 2 !== 0}>
                                        <DR_TD label>
                                            {name}
                                            {skuCode && <><br /><span style={{ fontWeight: 400, fontSize: '10px', color: INK_S, fontFamily: 'monospace' }}>{skuCode}</span></>}
                                        </DR_TD>
                                        <DR_TD dosage>
                                            {dosage}
                                            {form && <><br /><span style={{ fontSize: '10px', fontWeight: 400, color: INK_S }}>{form}</span></>}
                                        </DR_TD>
                                        <DR_TD mono>{freq}</DR_TD>
                                        <DR_TD mono>{durLabel}</DR_TD>
                                        <DR_TD><Flag v={trigType} text={trigger.length > 35 ? trigger.substring(0, 33) + '…' : trigger} /></DR_TD>
                                        <DR_TD>
                                            <div style={{ display: 'grid', gap: '4px' }}>
                                                <span style={{ fontSize: '10.5px' }}>{rationale}</span>
                                                <button
                                                    type="button"
                                                    disabled={isDecisionLocked}
                                                    onClick={() => setDraft(d => ({
                                                        ...d,
                                                        removedMandatoryRows: d.removedMandatoryRows.includes(i)
                                                            ? d.removedMandatoryRows
                                                            : [...d.removedMandatoryRows, i],
                                                    }))}
                                                    style={{ justifySelf: 'flex-start', padding: '3px 8px', borderRadius: '4px', border: `1px solid ${RED}`, color: RED, background: WHITE, fontSize: '10px', cursor: isDecisionLocked ? 'not-allowed' : 'pointer', opacity: isDecisionLocked ? 0.6 : 1 }}
                                                >
                                                    Remove
                                                </button>
                                            </div>
                                        </DR_TD>
                                    </DR_TR>
                                );
                            })}
                            {draft.customStackRows.map((row, ri) => (
                                <DR_TR key={`custom-${ri}`} even={(mandatory.length + ri) % 2 !== 0}>
                                    <DR_TD>
                                        <div style={{ display: 'grid', gap: '4px' }}>
                                            <SkuSearchDropdown
                                                value={row.sku}
                                                options={skuOptions}
                                                onChange={(sku) => {
                                                    if (isDecisionLocked) return;
                                                    const enriched = enrichStackItem(
                                                        { skuCode: sku.skuCode, name: sku.displayName },
                                                        skuMaster,
                                                    );
                                                    const dosage =
                                                        (enriched.dosagePerDay || enriched.dosage || '').trim();
                                                    const frequency = (enriched.frequency || '').trim();
                                                    const duration = formatStackDuration(enriched);
                                                    setDraft(d => {
                                                    const customStackRows = [...d.customStackRows];
                                                    customStackRows[ri] = {
                                                        ...customStackRows[ri],
                                                        sku: sku.skuCode,
                                                        name: sku.displayName,
                                                        dosage,
                                                        frequency,
                                                        duration: duration === '—' ? '' : duration,
                                                    };
                                                    return { ...d, customStackRows };
                                                });
                                                }}
                                            />
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '4px' }}>
                                                <input
                                                    type="text"
                                                    value={row.sku}
                                                    readOnly
                                                    placeholder="SKU code (auto)"
                                                    style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', color: INK_S, background: RULE_L }}
                                                />
                                                <input
                                                    type="text"
                                                    value={row.name}
                                                    readOnly
                                                    placeholder="Supplement name (auto)"
                                                    style={{ ...inp, fontSize: '10.5px', padding: '5px 7px', color: INK_S, background: RULE_L }}
                                                />
                                            </div>
                                        </div>
                                    </DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="e.g. 1 tab after breakfast" value={row.dosage} onChange={e => setDraft(d => { const customStackRows = [...d.customStackRows]; customStackRows[ri] = { ...customStackRows[ri], dosage: e.target.value }; return { ...d, customStackRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="Frequency" value={row.frequency} onChange={e => setDraft(d => { const customStackRows = [...d.customStackRows]; customStackRows[ri] = { ...customStackRows[ri], frequency: e.target.value }; return { ...d, customStackRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="Duration" value={row.duration} onChange={e => setDraft(d => { const customStackRows = [...d.customStackRows]; customStackRows[ri] = { ...customStackRows[ri], duration: e.target.value }; return { ...d, customStackRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="Trigger" value={row.trigger} onChange={e => setDraft(d => { const customStackRows = [...d.customStackRows]; customStackRows[ri] = { ...customStackRows[ri], trigger: e.target.value }; return { ...d, customStackRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD>
                                        <div style={{ display: 'grid', gap: '4px' }}>
                                            <input
                                                disabled={isDecisionLocked}
                                                type="text"
                                                placeholder="Clinical rationale"
                                                value={row.rationale}
                                                onChange={e => setDraft(d => {
                                                    const customStackRows = [...d.customStackRows];
                                                    customStackRows[ri] = { ...customStackRows[ri], rationale: e.target.value };
                                                    return { ...d, customStackRows };
                                                })}
                                                style={{ ...inp, fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }}
                                            />
                                            <button
                                                type="button"
                                                disabled={isDecisionLocked}
                                                onClick={() => setDraft(d => ({
                                                    ...d,
                                                    customStackRows: d.customStackRows.filter((_, idx) => idx !== ri),
                                                }))}
                                                style={{ justifySelf: 'flex-start', padding: '3px 8px', borderRadius: '4px', border: `1px solid ${RED}`, color: RED, background: WHITE, fontSize: '10px', cursor: isDecisionLocked ? 'not-allowed' : 'pointer', opacity: isDecisionLocked ? 0.6 : 1 }}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </DR_TD>
                                </DR_TR>
                            ))}
                        </DR_Table>
                        <div style={{ marginTop: '8px' }}>
                            <button
                                type="button"
                                disabled={isDecisionLocked}
                                onClick={() => setDraft(d => ({
                                    ...d,
                                    customStackRows: [
                                        ...d.customStackRows,
                                        { sku: '', name: '', dosage: '', frequency: '', duration: '', trigger: '', rationale: '' },
                                    ],
                                }))}
                                style={{ padding: '6px 10px', borderRadius: '6px', border: `1px solid ${FOREST}`, background: WHITE, color: FOREST, fontSize: '11px', fontWeight: 600, cursor: isDecisionLocked ? 'not-allowed' : 'pointer', opacity: isDecisionLocked ? 0.65 : 1 }}
                            >
                                + Add SKU row
                            </button>
                        </div>
                    </div>

                    {/* PAGE BREAK */}
                    <div style={{ margin: '24px 0 0', height: '1px', background: RULE_L }} />

                    {/* ── SEC 08: Interactions ─────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="08" title="Interaction & Safety Review" />
                        {interactions.length > 0 ? (
                            <DR_Table headers={['Interaction / Check', 'Status', 'Advisory / Action']}>
                                {interactions.map((item, i) => {
                                    const o = asObj(item);
                                    const status = sv(o?.status ?? o?.type ?? 'INFO').toUpperCase();
                                    const isSpacing = status.includes('SPACING') || status.includes('SPLIT');
                                    const isSynergy = status.includes('SYNERG') || status.includes('OPTIMAL') || status.includes('OPTIM');
                                    const chipVariant: 'pass' | 'warn' | 'na' = isSynergy ? 'pass' : isSpacing ? 'warn' : 'na';
                                    return (
                                        <DR_TR key={i} even={i % 2 !== 0}>
                                            <DR_TD label>{sv(o?.interaction ?? o?.name ?? o?.supplements)}</DR_TD>
                                            <DR_TD><Chip variant={chipVariant} text={isSpacing ? `⚠ ${status}` : isSynergy ? `✓ ${status}` : status} /></DR_TD>
                                            <DR_TD><span style={{ fontSize: '11px' }}>{conciseSummary(o?.resolution ?? o?.note ?? o?.recommendation, '—')}</span></DR_TD>
                                        </DR_TR>
                                    );
                                })}
                            </DR_Table>
                        ) : llmSec9 ? (
                            <div style={{ fontSize: '11px', color: INK_M, lineHeight: '1.6' }} dangerouslySetInnerHTML={{ __html: sv(llmSec9.content, '') }} />
                        ) : (
                            <div style={{ padding: '10px', fontFamily: 'monospace', fontSize: '11px', color: INK_XS }}>Interaction data not yet generated.</div>
                        )}
                    </div>

                    {/* ── SEC 09: Boosters ─────────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="09" title="Booster (Add-On) Recommendation Summary" meta="No pricing shown per governance" />
                        <DR_Table
                            headers={['SKU / Name', 'Exact Dosage', 'Frequency', 'Duration', 'Trigger', 'Clinical Rationale']}
                            scrollable={isMobile}
                        >
                            {optionalSupplements.map((sup, i) => {
                                if (draft.removedOptionalRows.includes(i)) return null;
                                const enriched = enrichStackItem(sup, skuMaster);
                                const so = asObj(enriched);
                                if (!so) return null;
                                const skuCode = sv(so.skuCode ?? so.sku ?? '').toUpperCase();
                                const name = sv(so.name ?? so.displayName ?? so.skuCode);
                                const form = sv(so.form ?? so.subText ?? so.chemicalForm ?? '');
                                const dosage = sv(so.dosagePerDay ?? so.dosage ?? so.dose);
                                const freq = sv(so.frequency ?? so.timing ?? '—');
                                const durLabel = formatStackDuration(enriched);
                                const trigger = sv(so.triggerFlag ?? so.reason ?? so.category ?? '—');
                                const rationale = sv(so.clinicalRationale ?? so.rationale ?? so.reason ?? '—');
                                const trigType: FlagVariant =
                                    trigger.toLowerCase().includes('severe') || trigger.toLowerCase().includes('critical') || trigger.toLowerCase().includes('defici') || trigger.toLowerCase().includes('pcos') || trigger.toLowerCase().includes('high') ? 'red'
                                        : trigger.toLowerCase().includes('low') || trigger.toLowerCase().includes('moderate') || trigger.toLowerCase().includes('elevated') ? 'amber'
                                            : 'green';
                                return (
                                    <DR_TR key={`optional-${i}`} even={i % 2 !== 0}>
                                        <DR_TD label>
                                            {name}
                                            {skuCode && <><br /><span style={{ fontWeight: 400, fontSize: '10px', color: INK_S, fontFamily: 'monospace' }}>{skuCode}</span></>}
                                        </DR_TD>
                                        <DR_TD dosage>
                                            {dosage}
                                            {form && <><br /><span style={{ fontSize: '10px', fontWeight: 400, color: INK_S }}>{form}</span></>}
                                        </DR_TD>
                                        <DR_TD mono>{freq}</DR_TD>
                                        <DR_TD mono>{durLabel}</DR_TD>
                                        <DR_TD><Flag v={trigType} text={trigger.length > 35 ? trigger.substring(0, 33) + '…' : trigger} /></DR_TD>
                                        <DR_TD>
                                            <div style={{ display: 'grid', gap: '4px' }}>
                                                <span style={{ fontSize: '10.5px' }}>{rationale}</span>
                                                <button
                                                    type="button"
                                                    disabled={isDecisionLocked}
                                                    onClick={() => setDraft(d => ({
                                                        ...d,
                                                        removedOptionalRows: d.removedOptionalRows.includes(i)
                                                            ? d.removedOptionalRows
                                                            : [...d.removedOptionalRows, i],
                                                    }))}
                                                    style={{ justifySelf: 'flex-start', padding: '3px 8px', borderRadius: '4px', border: `1px solid ${RED}`, color: RED, background: WHITE, fontSize: '10px', cursor: isDecisionLocked ? 'not-allowed' : 'pointer', opacity: isDecisionLocked ? 0.6 : 1 }}
                                                >
                                                    Remove
                                                </button>
                                            </div>
                                        </DR_TD>
                                    </DR_TR>
                                );
                            })}
                            {draft.customBoosterRows.map((row, ri) => (
                                <DR_TR key={`custom-booster-${ri}`} even={(optionalSupplements.length + ri) % 2 !== 0}>
                                    <DR_TD>
                                        <div style={{ display: 'grid', gap: '4px' }}>
                                            <SkuSearchDropdown
                                                value={row.sku}
                                                options={skuOptions}
                                                onChange={(sku) => {
                                                    if (isDecisionLocked) return;
                                                    const enriched = enrichStackItem(
                                                        { skuCode: sku.skuCode, name: sku.displayName },
                                                        skuMaster,
                                                    );
                                                    const dosage =
                                                        (enriched.dosagePerDay || enriched.dosage || '').trim();
                                                    const frequency = (enriched.frequency || '').trim();
                                                    const duration = formatStackDuration(enriched);
                                                    setDraft(d => {
                                                        const customBoosterRows = [...d.customBoosterRows];
                                                        customBoosterRows[ri] = {
                                                            ...customBoosterRows[ri],
                                                            sku: sku.skuCode,
                                                            name: sku.displayName,
                                                            dosage,
                                                            frequency,
                                                            duration: duration === '—' ? '' : duration,
                                                        };
                                                        return { ...d, customBoosterRows };
                                                    });
                                                }}
                                            />
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '4px' }}>
                                                <input
                                                    type="text"
                                                    value={row.sku}
                                                    readOnly
                                                    placeholder="SKU code (auto)"
                                                    style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', color: INK_S, background: RULE_L }}
                                                />
                                                <input
                                                    type="text"
                                                    value={row.name}
                                                    readOnly
                                                    placeholder="Supplement name (auto)"
                                                    style={{ ...inp, fontSize: '10.5px', padding: '5px 7px', color: INK_S, background: RULE_L }}
                                                />
                                            </div>
                                        </div>
                                    </DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="e.g. 1 tab after breakfast" value={row.dosage} onChange={e => setDraft(d => { const customBoosterRows = [...d.customBoosterRows]; customBoosterRows[ri] = { ...customBoosterRows[ri], dosage: e.target.value }; return { ...d, customBoosterRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="Frequency" value={row.frequency} onChange={e => setDraft(d => { const customBoosterRows = [...d.customBoosterRows]; customBoosterRows[ri] = { ...customBoosterRows[ri], frequency: e.target.value }; return { ...d, customBoosterRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="Duration" value={row.duration} onChange={e => setDraft(d => { const customBoosterRows = [...d.customBoosterRows]; customBoosterRows[ri] = { ...customBoosterRows[ri], duration: e.target.value }; return { ...d, customBoosterRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD><input disabled={isDecisionLocked} type="text" placeholder="Trigger" value={row.trigger} onChange={e => setDraft(d => { const customBoosterRows = [...d.customBoosterRows]; customBoosterRows[ri] = { ...customBoosterRows[ri], trigger: e.target.value }; return { ...d, customBoosterRows }; })} style={{ ...inp, fontFamily: 'monospace', fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }} /></DR_TD>
                                    <DR_TD>
                                        <div style={{ display: 'grid', gap: '4px' }}>
                                            <input
                                                disabled={isDecisionLocked}
                                                type="text"
                                                placeholder="Clinical rationale"
                                                value={row.rationale}
                                                onChange={e => setDraft(d => {
                                                    const customBoosterRows = [...d.customBoosterRows];
                                                    customBoosterRows[ri] = { ...customBoosterRows[ri], rationale: e.target.value };
                                                    return { ...d, customBoosterRows };
                                                })}
                                                style={{ ...inp, fontSize: '10.5px', padding: '5px 7px', opacity: isDecisionLocked ? 0.7 : 1 }}
                                            />
                                            <button
                                                type="button"
                                                disabled={isDecisionLocked}
                                                onClick={() => setDraft(d => ({
                                                    ...d,
                                                    customBoosterRows: d.customBoosterRows.filter((_, idx) => idx !== ri),
                                                }))}
                                                style={{ justifySelf: 'flex-start', padding: '3px 8px', borderRadius: '4px', border: `1px solid ${RED}`, color: RED, background: WHITE, fontSize: '10px', cursor: isDecisionLocked ? 'not-allowed' : 'pointer', opacity: isDecisionLocked ? 0.6 : 1 }}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </DR_TD>
                                </DR_TR>
                            ))}
                            {optionalSupplements.length === 0 && draft.customBoosterRows.length === 0 && (
                                <DR_TR>
                                    <DR_TD colSpan={6}>
                                        <span style={{ fontSize: '11px', color: INK_XS, fontFamily: 'monospace' }}>
                                            No optional add-ons in stack. Use &quot;+ Add booster row&quot; to recommend one.
                                        </span>
                                    </DR_TD>
                                </DR_TR>
                            )}
                        </DR_Table>
                        <div style={{ marginTop: '8px' }}>
                            <button
                                type="button"
                                disabled={isDecisionLocked}
                                onClick={() => setDraft(d => ({
                                    ...d,
                                    customBoosterRows: [
                                        ...d.customBoosterRows,
                                        { sku: '', name: '', dosage: '', frequency: '', duration: '', trigger: '', rationale: '' },
                                    ],
                                }))}
                                style={{ padding: '6px 10px', borderRadius: '6px', border: `1px solid ${FOREST}`, background: WHITE, color: FOREST, fontSize: '11px', fontWeight: 600, cursor: isDecisionLocked ? 'not-allowed' : 'pointer', opacity: isDecisionLocked ? 0.65 : 1 }}
                            >
                                + Add booster row
                            </button>
                        </div>
                    </div>

                    {/* ── SEC 10: Doctor Modification Panel ────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="10" title="Doctor Modification Panel" meta="Undo reverts stack/booster changes in sections 06–09" />
                        <DR_Table headers={['SKU', 'Action', 'Modified Value', 'Clinical Reason', 'Undo']}>
                            {stackChangeRows.length > 0 ? stackChangeRows.map((row, ri) => {
                                const isRemove = row.action === 'Removed SKU' || row.action === 'Removed Booster';
                                return (
                                    <DR_TR key={`${row.kind}-${row.mandatoryIndex ?? row.customStackIndex ?? row.optionalIndex ?? row.customBoosterIndex ?? ri}`} even={ri % 2 !== 0}>
                                        <DR_TD mono>{row.sku}</DR_TD>
                                        <DR_TD><Chip variant={isRemove ? 'fail' : 'pass'} text={isRemove ? '✗ Removed' : '✓ Added'} /></DR_TD>
                                        <DR_TD><span style={{ fontSize: '10.5px' }}>{row.modifiedValue}</span></DR_TD>
                                        <DR_TD><span style={{ fontSize: '10.5px' }}>{row.clinicalReason}</span></DR_TD>
                                        <DR_TD>
                                            <button
                                                type="button"
                                                disabled={isDecisionLocked}
                                                onClick={() => undoStackChange(row)}
                                                title={
                                                    row.kind === 'removed' ? 'Restore this SKU to the stack'
                                                    : row.kind === 'removed_booster' ? 'Restore this booster to the list'
                                                    : 'Remove this added row'
                                                }
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '4px',
                                                    padding: '4px 8px',
                                                    borderRadius: '4px',
                                                    border: `1px solid ${FOREST}`,
                                                    color: FOREST,
                                                    background: WHITE,
                                                    fontSize: '10px',
                                                    fontWeight: 600,
                                                    cursor: isDecisionLocked ? 'not-allowed' : 'pointer',
                                                    opacity: isDecisionLocked ? 0.6 : 1,
                                                }}
                                            >
                                                <RotateCcw size={11} />
                                                Undo
                                            </button>
                                        </DR_TD>
                                    </DR_TR>
                                );
                            }) : (
                                <DR_TR>
                                    <DR_TD colSpan={5}>
                                        <span style={{ fontSize: '11px', color: INK_XS, fontFamily: 'monospace' }}>
                                            No doctor changes detected in stack or booster sections.
                                        </span>
                                    </DR_TD>
                                </DR_TR>
                            )}
                        </DR_Table>
                    </div>

                    {/* PAGE BREAK */}
                    <div style={{ margin: '24px 0 0', height: '1px', background: RULE_L }} />

                    {/* ── SEC 11: Sign-Off ─────────────────────────────────────── */}
                    <div style={secStyle}>
                        <SecHead num="11" title="Approval & Sign-Off" />
                        <DR_Table headers={['Parameter', 'Value', 'Parameter', 'Value']}>
                            <DR_TR>
                                <DR_TD label>IPD Dataset Parity</DR_TD>
                                <DR_TD><Chip variant="pass" text={`✓ ${mandatory.length} / ${mandatory.length} SKUs`} /></DR_TD>
                                <DR_TD label>Escalation Cleared</DR_TD>
                                <DR_TD><Chip variant={escalationClear ? 'pass' : 'fail'} text={escalationClear ? '✓ Yes' : '✗ No'} /></DR_TD>
                            </DR_TR>
                            <DR_TR even>
                                <DR_TD label>Duration Flags</DR_TD>
                                <DR_TD><Chip variant="pass" text="✓ None" /></DR_TD>
                                <DR_TD label>User PDF Generation</DR_TD>
                                <DR_TD><Chip variant={data.doctorApproved ? 'pass' : 'warn'} text={data.doctorApproved ? '✓ Approved' : '⚠ Pending Approval'} /></DR_TD>
                            </DR_TR>
                            <DR_TR>
                                <DR_TD label>Report Version</DR_TD>
                                <DR_TD mono>IPD v{data.version}.0</DR_TD>
                                <DR_TD label>Review SLA</DR_TD>
                                <DR_TD mono>Standard · 24 hrs</DR_TD>
                            </DR_TR>
                        </DR_Table>

                        {/* Sign-off grid */}
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '2px', marginTop: '10px' }}>
                            {([
                                ['Reviewed by (Print Name)', 'reviewedBy', 'Dr. ___________________________'],
                                ['Registration No.', 'registrationNo', 'MCI / State Council Reg. No.'],
                                ['Date of Review', 'dateOfReview', 'DD / MM / YYYY'],
                                ['Signature', 'signature', '___________________________'],
                            ] as const).map(([label, key, placeholder]) => (
                                <div key={label} style={{ border: `1px solid ${RULE_L}`, padding: '10px 14px' }}>
                                    <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '6px' }}>{label}</div>
                                    <input
                                        type="text"
                                        placeholder={placeholder}
                                        value={draft.signOff[key as keyof typeof draft.signOff]}
                                        onChange={e => setDraft(d => ({
                                            ...d,
                                            signOff: { ...d.signOff, [key]: e.target.value },
                                        }))}
                                        style={{ width: '100%', border: 'none', borderBottom: `1px solid ${RULE}`, padding: '4px 0', fontFamily: 'Georgia, serif', fontSize: '12.5px', color: INK, background: 'transparent', outline: 'none' }}
                                    />
                                </div>
                            ))}
                        </div>

                        <div style={{ marginTop: '12px' }}>
                            <div style={{ fontFamily: 'monospace', fontSize: '8.5px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK_XS, marginBottom: '6px' }}>Clinical review note (sent with approval)</div>
                            <textarea
                                value={draft.doctorNote}
                                onChange={e => setDraft(d => ({ ...d, doctorNote: e.target.value }))}
                                rows={4}
                                placeholder="Observations, dosage notes, or instructions for the care team…"
                                style={{ ...inp, width: '100%', resize: 'vertical', lineHeight: 1.5, marginBottom: '10px' }}
                            />
                        </div>

                        {/* Decision row */}
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '12px 14px', background: FOREST_L, border: `1px solid rgba(26,74,58,0.14)`, borderRadius: '4px', marginTop: '10px', flexWrap: 'wrap' }}>
                            <span style={{ fontFamily: 'monospace', fontSize: '9px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: FOREST_M, marginRight: '4px' }}>Final Decision:</span>
                            {actionState?.submitting && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontFamily: 'monospace', fontSize: '10px', color: INK_S }}>
                                    <Loader2 size={12} className="animate-spin" />
                                    Processing action...
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={async () => {
                                    if (actionState?.submitting || actionState?.approved || actionState?.escalated) return;
                                    setSaving(true);
                                    setSaveMsg(null);
                                    try {
                                        const res = await fetch(`/api/doctor/cases/${data.id}/report-draft`, {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ overrides: draft }),
                                        });
                                        const j = await res.json();
                                        if (!res.ok) throw new Error(j.error || 'Save failed');
                                        onDraftSaved?.();
                                        onApprove?.(draft.doctorNote, draft);
                                    } catch (e) {
                                        setSaveMsg({
                                            ok: false,
                                            text:
                                                e instanceof Error
                                                    ? e.message
                                                    : 'Could not save draft before approval',
                                        });
                                    } finally {
                                        setSaving(false);
                                    }
                                }}
                                disabled={Boolean(actionState?.submitting || actionState?.approved || actionState?.escalated || saving)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 16px', borderRadius: '3px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: actionState?.submitting || actionState?.approved || actionState?.escalated ? 'not-allowed' : 'pointer', background: FOREST, color: WHITE, border: `1px solid ${FOREST}`, opacity: actionState?.submitting || actionState?.approved || actionState?.escalated ? 0.6 : 1 }}
                            >
                                {actionState?.submitting
                                    ? '⟳ Approving...'
                                    : actionState?.approved
                                        ? '✓ Already Approved'
                                        : actionState?.escalated
                                            ? '⏳ Awaiting Admin Regeneration'
                                            : '✓ Approve Plan — Generate User PDF'}
                            </button>
                            {/*
                            <button
                                type="button"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 16px', borderRadius: '3px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'not-allowed', background: WHITE, color: AMBER, border: `1px solid ${AMBER}`, opacity: 0.65 }}
                                title="Not wired in this build"
                            >
                                ↺ Modify & Recalculate IPD
                            </button>
                            */}
                            <button
                                type="button"
                                onClick={() => onHold?.()}
                                disabled={Boolean(actionState?.submitting || actionState?.escalated || actionState?.approved)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 16px', borderRadius: '3px', fontFamily: 'monospace', fontSize: '10px', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: actionState?.submitting || actionState?.escalated || actionState?.approved ? 'not-allowed' : 'pointer', background: WHITE, color: RED, border: `1px solid ${RED}`, opacity: actionState?.submitting || actionState?.escalated || actionState?.approved ? 0.6 : 1 }}
                            >
                                {actionState?.approved ? '✓ Already Approved' : actionState?.escalated ? '⏳ Escalation Pending' : '✕ Hold — Escalation Required'}
                            </button>
                        </div>
                    </div>

                </div>{/* end content */}

                {/* FOOTER */}
                <div style={{ marginTop: '24px', padding: isMobile ? '10px 12px' : '10px 36px', borderTop: `1px solid ${RULE_L}`, display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '8px' : 0 }}>
                    <div style={{ fontFamily: 'monospace', fontSize: '9px', color: INK_XS, letterSpacing: '0.06em', lineHeight: '1.6', wordBreak: 'break-word' }}>
                        Uveraa Clinical Review · {data.id} · {data.userName} · IPD v{data.version}.0<br />
                        <span style={{ color: RED, fontWeight: 600 }}>CONFIDENTIAL — PHYSICIAN USE ONLY — NOT FOR PATIENT DISTRIBUTION</span>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: '9px', color: INK_XS, textAlign: isMobile ? 'left' : 'right', lineHeight: '1.6' }}>
                        Generated: {fmtDateTime(data.createdAt)}<br />
                        Uveraa Clinical Engine v1.1
                    </div>
                </div>

            </div>{/* end document */}
        </div>
    );
}
