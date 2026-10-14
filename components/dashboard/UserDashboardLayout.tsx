'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import TrackerCard from '@/components/dashboard/TrackerCard';
import KitPaymentButton from '@/components/dashboard/KitPaymentButton';
import RescheduleCollection from '@/components/dashboard/RescheduleCollection';
import PlanReviewModal from '@/components/dashboard/PlanReviewModal';
import ChangePhoneModal from '@/components/dashboard/ChangePhoneModal';

export interface UserDashboardData {
    userName: string;
    phoneNumber?: string;
    bloodTest: {
        status: string;
        date: string | null;
        isCompleted: boolean;
    };
    bloodLab?: {
        locked: boolean;
        variant: 'uploaded' | 'thyrocare' | null;
        headline: string;
        detail: string;
        updatedAt: string | null;
        reportUrl?: string | null;
        canReschedule?: boolean;
        requestedDate?: string | null;
        requestedTime?: string | null;
    };
    secondaryQuiz: {
        progress: number;
        isCompleted: boolean;
    };
    consultation: {
        id: string | null;
        status: 'none' | 'pending' | 'done';
        canBook: boolean;
        preferredDate: string | null;
        createdAt: string | null;
        pendingMessage: string;
        isBooked: boolean;
    };
    report: any;
    hasUserReport?: boolean;
    ipdState?: string | null;
    ipdStack?: {
        mandatory: Array<{
            skuCode: string;
            name: string;
            category?: string;
            dosagePerDay?: string;
            durationWeeks?: number;
            reason?: string;
            subText?: string | null;
            competitionMRP30d?: number | null;
        }>;
        optional: Array<{
            skuCode: string;
            name: string;
            category?: string;
            dosagePerDay?: string;
            durationWeeks?: number;
            reason?: string;
            subText?: string | null;
            competitionMRP30d?: number | null;
        }>;
    } | null;
    mandatoryBasePrice?: number | null;
    /** Set once the first kit is paid: every month is this flat price, with no add-ons. */
    flatMonthlyPrice?: number | null;
    optionalAddonsTotal?: number | null;
    foundersDiscount?: boolean;
    /** Supplements actually selected & paid for at checkout — not the full doctor-recommended list. */
    paidKitStack?: {
        mandatory: Array<{
            skuCode: string;
            name: string;
            category?: string;
            dosagePerDay?: string;
            durationWeeks?: number;
            subText?: string | null;
        }>;
        optional: Array<{
            skuCode: string;
            name: string;
            category?: string;
            dosagePerDay?: string;
            durationWeeks?: number;
            subText?: string | null;
        }>;
    } | null;
    quizResponses: Record<string, any>;
    secondaryResponses: Record<string, any>;
    orders: any[];
    day1StartDate: string | null;
    /** Master switch for WhatsApp reminders (default on). */
    whatsappRemindersEnabled?: boolean;
    kitPayment?: {
        amount: number | null;
        tier: string | null;
        currency: string;
    };
    /** The first kit is paid for by the package; this is whether they have confirmed it yet. */
    kitConfirmation?: {
        required: boolean;
        orderId: string | null;
        confirmedAt: string | null;
        shippingAddress: string | null;
    } | null;
    email?: string | null;
    /** The monthly check-in for the kit ahead (Month 2 and on). */
    recalibration?: {
        cycleNumber: number | null;
        phase: 'locked' | 'open' | 'in_progress' | 'submitted' | 'released';
        daysUntilOpen: number | null;
    } | null;
    /** Structured address prefill for checkout — from the user's latest Thyrocare booking, if any. */
    checkoutAddressPrefill?: {
        mainAddress: string | null;
        city: string | null;
        state: string | null;
        pincode: string | null;
    } | null;
}

type TabId = 'home' | 'kit' | 'health' | 'account';

const RULE = '#EEE';
const PAPER = '#FFFFFF';
const ORANGE = '#FF4800';
const ORANGE_LIGHT = '#FFF5F0';
const GREEN = '#1B5E3F';
const GREY = '#F4F4F4';
const BLACK = '#111111';

function initials(name: string) {
    const p = name.trim().split(/\s+/).filter(Boolean);
    if (p.length === 0) return 'U';
    if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
    return (p[0][0] + p[p.length - 1][0]).toUpperCase();
}

// Renders the full health-report HTML document inside a Shadow DOM so that the
// report's CSS (global resets, custom properties) is fully isolated from the
// dashboard while the content sits in the normal page flow and scrolls naturally.
// skipSections: list of sec-num text values to remove (e.g. ['01', '02']) plus
// 'cover' to remove the cover block.
function UserReportEmbed({ html, skipSections }: { html: string; skipSections?: string[] }) {
    const hostRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = hostRef.current;
        if (!el || !html) return;

        const shadow = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
        shadow.innerHTML = html;

        // Strip the report's own max-width/centering and side padding so content
        // aligns with the dashboard sections above it (outer container handles padding).
        const embedOverride = document.createElement('style');
        embedOverride.textContent = `
          .wrap { max-width: none !important; padding-left: 0 !important; padding-right: 0 !important; }
          .sec, .sec-sm { padding-left: 0 !important; padding-right: 0 !important; }
          .sec-num { display: none !important; }

          /* Force all multi-column grids to be auto-fit responsive regardless of stored HTML CSS */
          .obs-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)) !important; }
          .focus-grid-cards { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
          .pcs-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)) !important; }
          .addon-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
          .safety-list { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)) !important; }
          .cta-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
          .timeline-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)) !important; }
          .id-band { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)) !important; }
          .sachet-hero { grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)) !important; }

          @media (max-width: 768px) {
            .sec { padding-left: 4px !important; padding-right: 4px !important; }
            .sec-sm { padding-left: 4px !important; padding-right: 4px !important; }
            .disclaimer { margin-left: 0 !important; margin-right: 0 !important; }
            .footer { padding-left: 4px !important; padding-right: 4px !important; }
            .score-section { grid-template-columns: 1fr !important; }
            .three-mo { grid-template-columns: 1fr !important; }
            .pcs-vs { flex-direction: column !important; }
            .review-strip { flex-direction: column !important; }
            .rv-phase + .rv-phase { border-left: none !important; border-top: 1px solid rgba(26,74,58,0.1) !important; }
            .diet-row { grid-template-columns: 1fr !important; }
            .diet-val { border-left: none !important; border-top: 1px solid rgba(26,74,58,0.08) !important; }
            .id-right { border-left: none !important; border-top: 1px solid rgba(26,74,58,0.12) !important; }
            .supp-wrap { border: none !important; border-radius: 0 !important; overflow: visible !important; }
            .supp-thead { display: none !important; }
            .supp-row { display: block !important; border: 1px solid rgba(26,74,58,0.12) !important; border-radius: 8px !important; margin-bottom: 10px !important; overflow: hidden !important; cursor: pointer; }
            .supp-cell { display: block !important; padding: 11px 14px !important; border-top: 1px solid rgba(26,74,58,0.08) !important; }
            .supp-cell:first-child { border-top: none !important; background: rgba(26,74,58,0.04) !important; position: relative !important; padding-right: 36px !important; user-select: none; }
            .supp-row .supp-cell:not(:first-child) { display: none !important; }
            .supp-row.supp-open .supp-cell { display: block !important; }
            .supp-cell:first-child::after { content: '▾'; position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 16px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
            .supp-row.supp-open .supp-cell:first-child::after { transform: translateY(-50%) rotate(180deg); }
            /* Observation panels accordion */
            .obs-panel { cursor: pointer !important; }
            .obs-panel .obs-body { display: none !important; }
            .obs-panel.obs-open .obs-body { display: block !important; }
            .obs-panel .obs-heading { position: relative !important; padding-right: 28px !important; margin-bottom: 0 !important; }
            .obs-panel .obs-heading::after { content: '▾'; position: absolute; right: 0; top: 50%; transform: translateY(-50%); font-size: 14px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
            .obs-panel.obs-open .obs-heading { margin-bottom: 10px !important; }
            .obs-panel.obs-open .obs-heading::after { transform: translateY(-50%) rotate(180deg); }
            /* Focus panels accordion */
            .focus-panel { cursor: pointer !important; }
            .focus-panel .focus-panel-body { display: none !important; }
            .focus-panel.focus-open .focus-panel-body { display: block !important; }
            .focus-panel .focus-panel-title { position: relative !important; padding-right: 28px !important; margin-bottom: 0 !important; }
            .focus-panel .focus-panel-title::after { content: '▾'; position: absolute; right: 0; top: 50%; transform: translateY(-50%); font-size: 14px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
            .focus-panel.focus-open .focus-panel-title { margin-bottom: 10px !important; }
            .focus-panel.focus-open .focus-panel-title::after { transform: translateY(-50%) rotate(180deg); }
            /* Diet rows accordion */
            .diet-row { cursor: pointer !important; }
            .diet-val { display: none !important; }
            .diet-row.diet-open .diet-val { display: block !important; }
            .diet-key { position: relative !important; padding-right: 36px !important; user-select: none; }
            .diet-key::after { content: '▾'; position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 14px; color: #AEA89F; display: inline-block; transition: transform 0.2s; }
            .diet-row.diet-open .diet-key::after { transform: translateY(-50%) rotate(180deg); }
          }
        `;
        shadow.appendChild(embedOverride);

        // Remove unwanted sections
        if (skipSections?.includes('cover')) {
            shadow.querySelector('.cover')?.remove();
        }
        if (skipSections?.length) {
            shadow.querySelectorAll('.sec, .sec-sm').forEach(sec => {
                const num = sec.querySelector('.sec-num')?.textContent?.trim() ?? '';
                if (skipSections.includes(num)) sec.remove();
            });
        }

        // Doctor's Note: move clinically-reviewed pill beside the heading,
        // drop the signature spacer line, and make the note more prominent.
        shadow.querySelectorAll('.sec, .sec-sm').forEach((sec) => {
            const title = sec.querySelector('.sec-title');
            if (!title || !/doctor'?s\s+note/i.test(title.textContent || '')) return;

            const box = sec.querySelector(':scope > div:not(.sec-head):not(.sec-rule)') as HTMLElement | null;
            if (!box) return;

            const children = Array.from(box.children) as HTMLElement[];
            const pill = children.find((el) =>
                /clinically\s+reviewed/i.test(el.textContent || ''),
            );
            const spacer = children.find((el) => {
                const style = el.getAttribute('style') || '';
                return /border-bottom/i.test(style) && /height\s*:\s*\d/i.test(style) && !(el.textContent || '').trim();
            });
            const note = children.find((el) => {
                const text = (el.textContent || '').trim();
                return text.startsWith('"') || /font-style\s*:\s*italic/i.test(el.getAttribute('style') || '');
            });

            if (pill && !title.parentElement?.contains(pill)) {
                const row = document.createElement('div');
                row.setAttribute(
                    'style',
                    'display:flex;align-items:center;flex-wrap:wrap;gap:12px 16px;',
                );
                title.replaceWith(row);
                row.appendChild(title);
                pill.style.marginBottom = '0';
                row.appendChild(pill);
            }
            spacer?.remove();
            if (note) {
                note.style.fontSize = '17px';
                note.style.fontWeight = '600';
                note.style.fontStyle = 'normal';
                note.style.color = 'var(--ink, #1a1a1a)';
                note.style.lineHeight = '1.65';
                note.style.marginTop = '20px';
            }
        });

        // Mobile accordions
        if (window.innerWidth <= 768) {
            shadow.querySelectorAll<HTMLElement>('.supp-row').forEach(row => {
                row.addEventListener('click', () => row.classList.toggle('supp-open'));
            });
            shadow.querySelectorAll<HTMLElement>('.obs-panel').forEach(panel => {
                panel.addEventListener('click', () => panel.classList.toggle('obs-open'));
            });
            shadow.querySelectorAll<HTMLElement>('.focus-panel').forEach(panel => {
                panel.addEventListener('click', () => panel.classList.toggle('focus-open'));
            });
            shadow.querySelectorAll<HTMLElement>('.diet-row').forEach(row => {
                row.addEventListener('click', () => row.classList.toggle('diet-open'));
            });
        }

        const sizeToContent = () => {
            const wrap = (shadow.querySelector<HTMLElement>('.wrap') ?? shadow.firstElementChild) as HTMLElement | null;
            if (wrap) el.style.height = wrap.scrollHeight + 'px';
        };

        const ro = new ResizeObserver(sizeToContent);
        const wrap = (shadow.querySelector<HTMLElement>('.wrap') ?? shadow.firstElementChild) as HTMLElement | null;
        if (wrap) ro.observe(wrap);
        const t = window.setTimeout(sizeToContent, 300);

        return () => { ro.disconnect(); window.clearTimeout(t); };
    }, [html, skipSections]);

    return <div ref={hostRef} style={{ width: '100%', display: 'block' }} />;
}

function SecLabel({ children }: { children: React.ReactNode }) {
    return (
        <p className="font-dash-mono text-[9px] uppercase tracking-[0.12em] text-[#8a8a84] mb-3">{children}</p>
    );
}

function SecTitle({ children }: { children: React.ReactNode }) {
    return <h2 className="font-dash-serif text-lg md:text-xl text-[#111111] mb-1">{children}</h2>;
}

export default function UserDashboardLayout({
    data,
    onLogout,
    onPaymentSuccess,
    onConsultationBooked,
    onDay1Started,
    onPhoneChanged,
}: {
    data: UserDashboardData;
    onLogout: () => void;
    onPaymentSuccess?: () => void;
    onConsultationBooked?: () => void | Promise<void>;
    onDay1Started?: () => void | Promise<void>;
    onPhoneChanged?: (phoneNumber: string) => void | Promise<void>;
}) {
    const [tab, setTab] = useState<TabId>(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            if (params.get('day1') === '1') return 'kit';
            const hash = window.location.hash.replace('#', '') as TabId;
            if (['home', 'kit', 'health', 'account'].includes(hash)) return hash;
        }
        return 'home';
    });
    const [streak, setStreak] = useState(0);
    const [calendarDays, setCalendarDays] = useState<Array<{ day: number; dateKey?: string; taken: boolean; missed: boolean }>>([]);
    const [skippedDates, setSkippedDates] = useState<string[]>([]);
    const [skipMode, setSkipMode] = useState(false);
    const [loadingCalendar, setLoadingCalendar] = useState(true);
    const [currentCycleDay, setCurrentCycleDay] = useState(1);
    const [movedSlot, setMovedSlot] = useState<{ date: string; time: string } | null>(null);
    const [symptoms, setSymptoms] = useState<Array<{ id: string; text: string; at: string }>>([]);
    const [symptomInput, setSymptomInput] = useState('');
    const [faqOpen, setFaqOpen] = useState<string | null>(null);
    const [paymentSuccessModal, setPaymentSuccessModal] = useState(false);
    const [showPlanModal, setShowPlanModal] = useState(false);
    const [showChangePhoneModal, setShowChangePhoneModal] = useState(false);
    const [displayPhoneNumber, setDisplayPhoneNumber] = useState(data.phoneNumber ?? '');
    const [whatsappRemindersOn, setWhatsappRemindersOn] = useState<boolean>(data.whatsappRemindersEnabled ?? true);
    const [remindersSaving, setRemindersSaving] = useState(false);

    useEffect(() => {
        setWhatsappRemindersOn(data.whatsappRemindersEnabled ?? true);
    }, [data.whatsappRemindersEnabled]);

    const toggleWhatsappReminders = useCallback(async () => {
        const next = !whatsappRemindersOn;
        setRemindersSaving(true);
        try {
            const res = await fetch('/api/dashboard/reminders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled: next }),
            });
            if (!res.ok) throw new Error('save failed');
            setWhatsappRemindersOn(next);
        } catch {
            // Leave the switch where it was on failure.
        } finally {
            setRemindersSaving(false);
        }
    }, [whatsappRemindersOn]);
    // WhatsApp payment CTAs: pay=1 Month 1, pay=2 Month 2 (see whatsapp-link route).
    const [payDeepLink, setPayDeepLink] = useState<string | null>(() => {
        if (typeof window === 'undefined') return null;
        const pay = new URLSearchParams(window.location.search).get('pay');
        return pay && /^\d{1,2}$/.test(pay) ? pay : null;
    });
    // WhatsApp delivered CTA lands as /dashboard?day1=1#kit — highlight the Day 1 start card.
    const [day1DeepLink, setDay1DeepLink] = useState(
        () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('day1') === '1',
    );
    const [day1Highlight, setDay1Highlight] = useState(day1DeepLink);
    const [homeReportHtml, setHomeReportHtml] = useState<string | null>(null);
    const [homeReportLoading, setHomeReportLoading] = useState(false);

    const day1StartDate = data.day1StartDate;
    const orders = data.orders || [];
    const report = data.report;
    const bt = data.bloodTest?.status || 'pending';
    const bloodLab = data.bloodLab;
    const kitAmount = data.kitPayment?.amount ?? null;
    const kitTier = data.kitPayment?.tier ?? null;

    useEffect(() => {
        setDisplayPhoneNumber(data.phoneNumber ?? '');
    }, [data.phoneNumber]);

    useEffect(() => {
        window.history.replaceState(window.history.state, '', `#${tab}`);
    }, [tab]);

    useEffect(() => {
        if (!data.hasUserReport || homeReportHtml !== null || homeReportLoading) return;
        setHomeReportLoading(true);
        fetch('/api/report/user-report/html?noGenerate=true')
            .then(r => r.ok ? r.json() : null)
            // 404 here means the stored report is stale (older template version) —
            // fall through to the generating endpoint so it re-renders with the latest template.
            .then(d => d?.htmlContent ? d : fetch('/api/report/user-report/html').then(r => r.ok ? r.json() : null))
            .then(d => { if (d?.htmlContent) setHomeReportHtml(d.htmlContent); })
            .catch(() => {})
            .finally(() => setHomeReportLoading(false));
    }, [data.hasUserReport, homeReportHtml, homeReportLoading]);

    useEffect(() => {
        const onHashChange = () => {
            const hash = window.location.hash.replace('#', '') as TabId;
            if (['home', 'kit', 'health', 'account'].includes(hash)) setTab(hash);
        };
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, []);

    useEffect(() => {
        if (!day1StartDate) {
            setCurrentCycleDay(0);
            return;
        }
        const startDate = new Date(day1StartDate);
        const today = new Date();
        const diffTime = today.getTime() - startDate.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const dayInCycle = (diffDays % 30) + 1;
        setCurrentCycleDay(dayInCycle > 0 ? dayInCycle : 1);
    }, [day1StartDate]);

    useEffect(() => {
        const run = async () => {
            try {
                const res = await fetch('/api/tracker/status');
                const j = await res.json();
                if (res.ok) setStreak(j.streak ?? 0);
            } catch {
                /* ignore */
            }
        };
        run();
    }, []);

    const fetchCalendar = useCallback(async () => {
        try {
            const res = await fetch('/api/tracker/calendar');
            if (res.ok) {
                const j = await res.json();
                setCalendarDays(j.days || []);
                setSkippedDates(Array.isArray(j.skippedDates) ? j.skippedDates : []);
                if (typeof j.currentDay === 'number' && j.currentDay > 0) setCurrentCycleDay(j.currentDay);
            } else {
                setCalendarDays(
                    Array.from({ length: 30 }, (_, i) => ({ day: i + 1, taken: false, missed: false }))
                );
            }
        } catch {
            setCalendarDays(Array.from({ length: 30 }, (_, i) => ({ day: i + 1, taken: false, missed: false })));
        } finally {
            setLoadingCalendar(false);
        }
    }, []);

    useEffect(() => {
        fetchCalendar();
        // The sachet card can skip today; the grid has to follow.
        window.addEventListener('tracker:changed', fetchCalendar);
        return () => window.removeEventListener('tracker:changed', fetchCalendar);
    }, [fetchCalendar]);

    const setDaySkipped = useCallback(
        async (dateKey: string, skipped: boolean) => {
            try {
                await fetch('/api/tracker/skip', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ dateKey, skipped }),
                });
            } catch {
                /* ignore */
            }
            setSkipMode(false);
            await fetchCalendar();
            window.dispatchEvent(new Event('tracker:status'));
        },
        [fetchCalendar]
    );

    const toggleCalendarDay = useCallback(
        async (day: number) => {
            const prevTaken = calendarDays.find((d) => d.day === day)?.taken;
            const updated = calendarDays.map((d) => (d.day === day ? { ...d, taken: !d.taken } : d));
            setCalendarDays(updated);
            try {
                await fetch('/api/tracker/calendar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ day, taken: !prevTaken }),
                });
            } catch {
                /* ignore */
            }
        },
        [calendarDays]
    );

    const pipeline = useMemo(() => {
        const questionnaireDone = Object.keys(data.quizResponses || {}).length > 0;
        const labDone =
            !!bloodLab?.locked ||
            ['analyzed', 'uploaded', 'completed', 'scheduled', 'pending', 'sample_collected', 'processing'].includes(
                bt,
            );
        const planConfirmed = !!report;
        const PAID_STATUSES = [
            'completed', 'processing', 'dispatched', 'delivered',
            'NEW', 'IN_PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED',
            'PRINTED', 'PACKING', 'QC_PASSED', 'INVOICED', 'ACTIVE',
        ];
        const kitOrders = orders.filter((o: any) => o.uvOrderId != null);
        const paymentDone = kitOrders.some((o: any) => PAID_STATUSES.includes(o.status));
        // The package pays for the first kit, but nothing is prepared or sent until the person has
        // reviewed it and told us where to send it. An order row can be ahead of that (the package
        // order starts out in processing), and the tracker showed "Dispatched" for someone who had
        // not confirmed anything.
        const awaitingConfirmation = Boolean(data.kitConfirmation?.required && data.ipdStack);
        // Past NEW — ops has started preparing the kit
        const processingDone = !awaitingConfirmation && kitOrders.some((o: any) =>
            [
                'IN_PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED', 'ACTIVE',
                'PRINTED', 'PACKING', 'QC_PASSED', 'INVOICED',
                'processing', 'dispatched', 'delivered',
            ].includes(o.status),
        );
        const dispatched = !awaitingConfirmation && kitOrders.some((o: any) =>
            ['dispatched', 'SHIPPED', 'DELIVERED', 'delivered'].includes(o.status)
        );
        // Only the real delivered ops/legacy states — never SHIPPED, ACTIVE, or
        // inferred from tracking/deliveryDate without status DELIVERED.
        const delivered = !awaitingConfirmation && kitOrders.some((o: any) => o.status === 'DELIVERED' || o.status === 'delivered');
        const planActive = delivered && planConfirmed;

        const steps = [
            { key: 'q', label: 'Questionnaire', done: questionnaireDone },
            { key: 'lab', label: 'Lab Report', done: labDone },
            { key: 'plan', label: 'Plan Confirmed', done: planConfirmed },
            { key: 'pay', label: 'Payment', done: paymentDone },
            { key: 'proc', label: 'Processing', done: processingDone },
            { key: 'disp', label: 'Dispatched', done: dispatched },
            { key: 'del', label: 'Delivered', done: delivered },
            { key: 'act', label: 'Plan Active', done: planActive },
        ];

        let activeIdx = steps.findIndex((s) => !s.done);
        if (activeIdx < 0) activeIdx = steps.length - 1;

        return { steps, activeIdx };
    }, [data.quizResponses, data.kitConfirmation, data.ipdStack, bt, report, orders, bloodLab?.locked]);

    const paidKitCount = useMemo(
        () =>
            orders.filter(
                (o: any) =>
                    o.uvOrderId != null &&
                    [
                        'completed', 'processing', 'dispatched', 'delivered',
                        'NEW', 'IN_PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED',
                        'PRINTED', 'PACKING', 'QC_PASSED', 'INVOICED', 'ACTIVE',
                    ].includes(o.status),
            ).length,
        [orders],
    );

    const recalibration = data.recalibration ?? null;
    const recalibrationOpen = recalibration?.phase === 'open' || recalibration?.phase === 'in_progress';
    const recalibrationSent = recalibration?.phase === 'submitted';

    const showKitPayment = useMemo(() => {
        const questionnaireDone = Object.keys(data.quizResponses || {}).length > 0;
        const planConfirmed = !!report;
        const labDone =
            !!bloodLab?.locked ||
            ['analyzed', 'uploaded', 'completed', 'scheduled', 'pending', 'sample_collected', 'processing'].includes(
                bt,
            );
        const baseReady =
            typeof kitAmount === 'number' &&
            kitAmount > 0 &&
            questionnaireDone &&
            labDone &&
            planConfirmed &&
            typeof onPaymentSuccess === 'function' &&
            !!data.ipdStack;

        // Month 1 unpaid, or a later month only once the plan rebuilt from that month's check-in has
        // been released: until then the person is shown nothing to pay for.
        if (!baseReady) return false;
        if (paidKitCount === 0) return true;
        return recalibration?.phase === 'released';
    }, [
        data.quizResponses,
        data.ipdStack,
        report,
        bloodLab?.locked,
        bt,
        kitAmount,
        onPaymentSuccess,
        paidKitCount,
        recalibration?.phase,
    ]);

    /** The kit being paid for: 1 for the first, then one more for each already paid. */
    const paymentCycleMonth = paidKitCount >= 1 ? paidKitCount + 1 : 1;

    /**
     * The ₹2,000 package already paid for the first kit. Once a doctor releases the plan, what
     * is left is the person agreeing to it and telling us where to send it.
     */
    const kitConfirmation = data.kitConfirmation ?? null;
    const needsKitConfirmation = Boolean(kitConfirmation?.required && data.ipdStack);

    useEffect(() => {
        if (!payDeepLink || !showKitPayment || !data.ipdStack) return;
        // Only open when the deep-link cycle matches what's currently payable.
        if (payDeepLink !== String(paymentCycleMonth)) {
            setPayDeepLink(null);
            return;
        }
        setShowPlanModal(true);
        setPayDeepLink(null);
        // Strip pay= from the URL so refresh doesn't re-open.
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.has('pay')) {
                url.searchParams.delete('pay');
                const qs = url.searchParams.toString();
                const hash = url.hash || '';
                window.history.replaceState(window.history.state, '', `${url.pathname}${qs ? `?${qs}` : ''}${hash}`);
            }
        }
    }, [payDeepLink, showKitPayment, data.ipdStack, paymentCycleMonth]);

    useEffect(() => {
        if (!day1DeepLink) return;
        setTab('kit');
        // Strip the query so a refresh doesn't keep re-triggering the highlight.
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.has('day1')) {
                url.searchParams.delete('day1');
                const qs = url.searchParams.toString();
                window.history.replaceState(window.history.state, '', `${url.pathname}${qs ? `?${qs}` : ''}#kit`);
            }
        }
        const scrollT = window.setTimeout(() => {
            document.getElementById('day1-tracker')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setDay1DeepLink(false);
        }, 150);
        const clearHighlightT = window.setTimeout(() => setDay1Highlight(false), 5000);
        return () => {
            window.clearTimeout(scrollT);
            window.clearTimeout(clearHighlightT);
        };
    }, [day1DeepLink]);

    const overallScore = report?.scores?.overallScore ?? null;
    const arcLen = 201;
    const scorePct = overallScore != null ? Math.min(100, Math.max(0, overallScore)) : 0;
    const dashOffset = arcLen * (1 - scorePct / 100);

    const domainRows = useMemo(() => {
        const s = report?.scores;
        if (!s) return [];
        const pairs: { label: string; value: number }[] = [
            { label: 'Energy & Vitality', value: s.energyScore },
            { label: 'Sleep & Recovery', value: s.sleepScore },
            { label: 'Metabolic Health', value: s.metabolicScore ?? s.stressScore },
            { label: 'Inflammation / Stress', value: s.stressScore },
            { label: 'Gut & Digestion', value: s.gutScore },
            { label: 'Skin & Hair', value: s.skinHairScore },
        ].filter((x) => typeof x.value === 'number' && !Number.isNaN(x.value));
        return pairs.slice(0, 6);
    }, [report]);

    const kitProgressPct = Math.min(100, Math.max(0, (currentCycleDay / 30) * 100));
    const nextReview = useMemo(() => {
        if (!day1StartDate) return null;
        const d = new Date(day1StartDate);
        d.setDate(d.getDate() + 30);
        return d;
    }, [day1StartDate]);
    const daysToRecal = nextReview
        ? Math.max(0, Math.ceil((nextReview.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
        : null;
    const quarterlyDays = daysToRecal != null ? daysToRecal + 60 : null;

    const chartMonths = useMemo(() => {
        const out: { key: string; label: string; val: number | null }[] = [];
        const now = new Date();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const isCurrent = i === 0;
            out.push({
                key: `${d.getFullYear()}-${d.getMonth()}`,
                label: d.toLocaleDateString('en-US', { month: 'short' }),
                val: isCurrent && overallScore != null ? overallScore : null,
            });
        }
        return out;
    }, [overallScore]);

    const addSymptom = () => {
        const t = symptomInput.trim();
        if (!t) return;
        const now = new Date();
        setSymptoms((prev) => [
            {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                text: t,
                at: now.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
            },
            ...prev,
        ]);
        setSymptomInput('');
    };

    const deficiencies = Array.isArray(report?.deficiencies) ? report.deficiencies : [];

    const tabBtn = (id: TabId, label: string) => (
        <button
            type="button"
            key={id}
            onClick={() => setTab(id)}
            className={`flex-1 min-w-0 px-1 py-2.5 text-[11px] md:text-sm font-medium border-b-2 transition-colors ${
                tab === id
                    ? 'font-semibold'
                    : 'text-[#8a8a84] border-transparent hover:text-[#111111]'
            }`}
            style={tab === id ? { color: ORANGE, borderColor: ORANGE } : {}}
        >
            {label}
        </button>
    );

    return (
        <div className="min-h-screen pb-28 md:pb-24" style={{ background: PAPER, color: '#1a1a18' }}>
            <header className="sticky top-[var(--chrome-top-h)] z-[90] text-white shadow-md" style={{ background: BLACK }}>
                <div className="max-w-6xl mx-auto px-4 md:px-8 py-3.5 md:py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                        <Link
                            href="/"
                            className="hidden sm:inline text-xs text-white/60 hover:text-white shrink-0"
                        >
                            ← Home
                        </Link>
                        <Image
                            src="/uveraa-logo.png"
                            alt="Uveraa logo"
                            width={160}
                            height={44}
                            className="h-8 md:h-9 w-auto"
                        />
                    </div>
                    <div className="flex items-center gap-2 md:gap-3 shrink-0">
                        <div className="text-right hidden sm:block">
                            <div className="text-xs text-white/70 leading-tight max-w-[140px] md:max-w-[220px] truncate">
                                {data.userName}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onLogout}
                            className="text-[11px] md:text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-white/30 text-white/90 hover:bg-white/10"
                        >
                            Log out
                        </button>
                        <div
                            className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-white/20 flex items-center justify-center text-xs md:text-sm font-medium"
                            aria-hidden
                        >
                            {initials(data.userName)}
                        </div>
                    </div>
                </div>
            </header>

            <nav className="sticky top-[calc(var(--chrome-top-h)_+_52px)] md:top-[calc(var(--chrome-top-h)_+_60px)] z-[80] bg-white border-b" style={{ borderColor: RULE }}>
                <div className="max-w-6xl mx-auto flex">{tabBtn('home', 'Home')}{tabBtn('kit', 'My Kit')}{tabBtn('health', 'Health')}{tabBtn('account', 'Account')}</div>
            </nav>

            <div className="max-w-6xl mx-auto px-4 md:px-8 pt-5 md:pt-8">
                {tab === 'home' && (
                    <div className="space-y-6 md:space-y-8 pb-2">
                        {(recalibrationOpen || recalibrationSent || (recalibration?.phase === 'locked' && recalibration.daysUntilOpen != null && recalibration.daysUntilOpen <= 9)) &&
                            recalibration?.cycleNumber && (
                                <section
                                    className="rounded-2xl border p-4 md:p-6 shadow-sm"
                                    style={{ borderColor: ORANGE, background: ORANGE_LIGHT }}
                                >
                                    <SecLabel>Month {recalibration.cycleNumber} check-in</SecLabel>
                                    {recalibrationOpen ? (
                                        <>
                                            <SecTitle>Time to recalibrate your plan</SecTitle>
                                            <p className="text-sm text-[#444] mb-3">
                                                A few minutes of questions about how this month went. Our doctors use them to rebuild
                                                your Month {recalibration.cycleNumber} kit.
                                            </p>
                                            <a
                                                href="/recalibrate"
                                                className="inline-flex rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
                                                style={{ background: BLACK }}
                                            >
                                                {recalibration.phase === 'in_progress' ? 'Continue my check-in' : 'Start my check-in'}
                                            </a>
                                        </>
                                    ) : recalibrationSent ? (
                                        <>
                                            <SecTitle>Your Month {recalibration.cycleNumber} plan is being prepared</SecTitle>
                                            <p className="text-sm text-[#444]">
                                                We have your check-in. Our clinical team is rebuilding your plan and it will appear
                                                here for you to review as soon as it is ready.
                                            </p>
                                        </>
                                    ) : (
                                        <>
                                            <SecTitle>Your check-in opens soon</SecTitle>
                                            <p className="text-sm text-[#444]">
                                                It opens on day 21 of your kit, in {recalibration.daysUntilOpen} day
                                                {recalibration.daysUntilOpen === 1 ? '' : 's'}. We will message you on WhatsApp.
                                            </p>
                                        </>
                                    )}
                                </section>
                            )}
                        <section
                            className="rounded-2xl border bg-white p-4 md:p-6 shadow-sm"
                            style={{ borderColor: RULE }}
                        >
                            <SecLabel>Plan Status</SecLabel>
                            <div className="flex flex-row overflow-x-auto gap-0 pb-1 -mx-1 px-1 lg:gap-3 lg:justify-between lg:overflow-x-visible pt-0.5">
                                        {pipeline.steps.map((step, idx) => {
                                            const isActive = idx === pipeline.activeIdx && !step.done;
                                            const isDone = step.done;
                                            return (
                                                <div
                                                    key={step.key}
                                                    className="flex flex-col items-center min-w-[76px] lg:min-w-0 lg:flex-1 relative shrink-0"
                                                >
                                                    <div
                                                        className={`relative z-[1] w-[26px] h-[26px] rounded-full flex items-center justify-center text-[10px] font-semibold ${
                                                            isDone
                                                                ? 'text-white'
                                                                : isActive
                                                                  ? 'text-white'
                                                                  : 'bg-white text-[#8a8a84] border-2'
                                                        }`}
                                                        style={
                                                            isActive
                                                                ? {
                                                                      background: ORANGE,
                                                                      borderColor: 'transparent',
                                                                      boxShadow: `0 0 0 4px ${ORANGE_LIGHT}`,
                                                                  }
                                                                : isDone
                                                                  ? { background: BLACK }
                                                                  : { borderColor: RULE }
                                                        }
                                                    >
                                                        {isDone ? '✓' : isActive ? '→' : ''}
                                                    </div>
                                                    <div className="text-center mt-2 px-0.5">
                                                        <div
                                                            className={`text-[10px] font-medium leading-tight ${
                                                                isDone || isActive ? 'text-ink' : 'text-[#8a8a84]'
                                                            }`}
                                                        >
                                                            {step.label}
                                                        </div>
                                                        {isDone && (
                                                            <span
                                                                className="inline-block mt-1 text-[9px] px-1.5 py-0.5 rounded-full font-medium"
                                                                style={{ background: GREY, color: BLACK }}
                                                            >
                                                                Done
                                                            </span>
                                                        )}
                                                        {isActive && (
                                                            <span
                                                                className="inline-block mt-1 text-[9px] px-1.5 py-0.5 rounded-full font-medium"
                                                                style={{ background: ORANGE_LIGHT, color: ORANGE }}
                                                            >
                                                                Current
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                        </section>

                        {needsKitConfirmation && data.ipdStack ? (
                            <section
                                className="rounded-2xl border overflow-hidden shadow-sm"
                                style={{ borderColor: '#DDD' }}
                            >
                                <div
                                    className="flex items-center gap-3 px-4 md:px-5 py-3.5"
                                    style={{ background: GREY, borderBottom: `1px solid #DDD` }}
                                >
                                    <div
                                        className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                                        style={{ background: BLACK }}
                                        aria-hidden
                                    >
                                        ✓
                                    </div>
                                    <span className="text-sm font-semibold text-[#111111]">
                                        Your plan has been approved by the doctor
                                    </span>
                                </div>
                                <div className="px-4 md:px-5 py-4">
                                    <p className="text-xs text-ink-mid mb-3">
                                        Your supplements are already covered by your package. Review what the
                                        doctor chose and confirm where to send it.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setShowPlanModal(true)}
                                        className="w-full rounded-xl py-3.5 px-6 text-sm font-semibold text-white transition hover:opacity-90"
                                        style={{ background: BLACK }}
                                    >
                                        Review and confirm supplements
                                    </button>
                                </div>
                            </section>
                        ) : null}

                        {showKitPayment && data.ipdStack ? (
                            <section
                                className="rounded-2xl border overflow-hidden shadow-sm"
                                style={{ borderColor: '#DDD' }}
                            >
                                {/* Approval row */}
                                <div
                                    className="flex items-center gap-3 px-4 md:px-5 py-3.5"
                                    style={{ background: GREY, borderBottom: `1px solid #DDD` }}
                                >
                                    <div
                                        className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                                        style={{ background: BLACK }}
                                        aria-hidden
                                    >
                                        ✓
                                    </div>
                                    <span className="text-sm font-semibold text-[#111111]">
                                        Your plan has been approved by the doctor
                                    </span>
                                </div>

                                {/* Summary + CTA */}
                                <div className="flex items-center justify-between gap-4 px-4 md:px-5 py-4 bg-white">
                                    <div>
                                        <div className="text-xs text-ink-mid leading-snug">
                                            <span className="font-semibold text-ink">
                                                {data.ipdStack.mandatory.length} core
                                            </span>
                                            {data.ipdStack.optional.length > 0 && (
                                                <span className="text-[#8a8a84]">
                                                    {' '}+ {data.ipdStack.optional.length} optional add-on
                                                    {data.ipdStack.optional.length > 1 ? 's' : ''}
                                                </span>
                                            )}
                                            <span className="text-[#8a8a84]"> · 30-day kit</span>
                                        </div>
                                        {data.mandatoryBasePrice != null && (
                                            <div className="mt-0.5">
                                                <span className="text-[10px] text-[#8a8a84]">{data.flatMonthlyPrice ? 'this month ' : 'from '}</span>
                                                <span className="font-dash-serif text-xl text-[#111111]">
                                                    {new Intl.NumberFormat('en-IN', {
                                                        style: 'currency',
                                                        currency: 'INR',
                                                        maximumFractionDigits: 0,
                                                    }).format(data.mandatoryBasePrice)}
                                                </span>
                                                {!!data.optionalAddonsTotal && (
                                                    <span className="text-[10px] text-[#8a8a84]">
                                                        {' '}+{' '}
                                                        {new Intl.NumberFormat('en-IN', {
                                                            style: 'currency',
                                                            currency: 'INR',
                                                            maximumFractionDigits: 0,
                                                        }).format(data.optionalAddonsTotal)}{' '}
                                                        for add-ons
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowPlanModal(true)}
                                        className="shrink-0 rounded-xl py-2.5 px-4 text-sm font-semibold text-white transition hover:opacity-90"
                                        style={{ background: BLACK }}
                                    >
                                        Review &amp; Pay
                                    </button>
                                </div>
                            </section>
                        ) : showKitPayment && !data.ipdStack ? (
                            <section
                                className="rounded-2xl border overflow-hidden shadow-sm bg-white"
                                style={{ borderColor: '#DDD' }}
                            >
                                <div
                                    className="flex items-center gap-3 px-4 md:px-5 py-3.5"
                                    style={{ background: GREY, borderBottom: `1px solid #DDD` }}
                                >
                                    <div
                                        className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                                        style={{ background: BLACK }}
                                        aria-hidden
                                    >
                                        ✓
                                    </div>
                                    <span className="text-sm font-semibold text-[#111111]">
                                        Your plan has been approved by the doctor
                                    </span>
                                </div>
                                <div className="px-4 md:px-5 py-4">
                                    <p className="text-xs text-ink-mid mb-3">
                                        Your kit payment is ready. Review details in your PDF and complete payment below.
                                    </p>
                                    <KitPaymentButton
                                        amountInr={kitAmount ?? 0}
                                        userName={data.userName}
                                        phoneNumber={data.phoneNumber ?? ''}
                                        tierLabel={kitTier}
                                        onSuccess={() => {
                                            setPaymentSuccessModal(true);
                                            window.setTimeout(() => {
                                                setPaymentSuccessModal(false);
                                                onPaymentSuccess?.();
                                            }, 2800);
                                        }}
                                    />
                                </div>
                            </section>
                        ) : null}

                        <section>
                            <SecLabel>Uveraa Body Score</SecLabel>
                            {overallScore != null ? (
                                            <div className="rounded-2xl p-5 md:p-6 text-white" style={{ background: BLACK }}>
                                                <div className="flex flex-col items-center mb-5">
                                                    <div className="relative w-40 h-[88px]">
                                                        <svg viewBox="0 0 160 88" className="w-full h-full" fill="none" aria-hidden>
                                                            <path
                                                                d="M16 80 A64 64 0 0 1 144 80"
                                                                stroke="rgba(255,255,255,0.12)"
                                                                strokeWidth="10"
                                                                strokeLinecap="round"
                                                            />
                                                            <path
                                                                d="M16 80 A64 64 0 0 1 144 80"
                                                                stroke={ORANGE}
                                                                strokeWidth="10"
                                                                strokeLinecap="round"
                                                                strokeDasharray={arcLen}
                                                                strokeDashoffset={dashOffset}
                                                            />
                                                        </svg>
                                                        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 text-center">
                                                            <div className="font-dash-serif text-4xl leading-none">{overallScore}</div>
                                                            <div className="text-[10px] uppercase tracking-widest text-white/50 mt-0.5">
                                                                / 100
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex gap-1.5 mb-5">
                                                    <div className="flex-1 rounded-lg bg-white/10 py-2.5 px-2 text-center min-w-0">
                                                        <div className="text-[9px] text-white/50 uppercase tracking-wide">
                                                            Baseline
                                                        </div>
                                                        <div className="font-dash-serif text-lg md:text-xl text-white">
                                                            {overallScore}
                                                        </div>
                                                    </div>
                                                    <div className="flex-1 rounded-lg bg-white/10 py-2.5 px-2 text-center min-w-0">
                                                        <div className="text-[9px] text-white/50 uppercase tracking-wide">
                                                            Day 30
                                                        </div>
                                                        <div className="font-dash-serif text-base text-white/35">—</div>
                                                    </div>
                                                    <div className="flex-1 rounded-lg bg-white/10 py-2.5 px-2 text-center min-w-0">
                                                        <div className="text-[9px] text-white/50 uppercase tracking-wide">
                                                            Day 60
                                                        </div>
                                                        <div className="font-dash-serif text-base text-white/35">—</div>
                                                    </div>
                                                </div>
                                                {domainRows.length > 0 && (
                                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                                        {domainRows.map((d) => {
                                                            const v = Math.round(d.value);
                                                            const barColor =
                                                                v >= 75 ? ORANGE : v >= 55 ? '#D4AF37' : '#888888';
                                                            return (
                                                                <div
                                                                    key={d.label}
                                                                    className="rounded-xl px-3 py-2.5 bg-white/10"
                                                                >
                                                                    <div className="text-[10px] text-white/60 mb-1">{d.label}</div>
                                                                    <div className="font-dash-serif text-xl">{v}</div>
                                                                    <div className="h-0.5 bg-white/15 rounded mt-1.5 overflow-hidden">
                                                                        <div
                                                                            className="h-full rounded"
                                                                            style={{ width: `${v}%`, background: barColor }}
                                                                        />
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                    ) : (
                                        <div
                                            className="rounded-2xl border p-6 text-sm text-ink-mid"
                                            style={{ borderColor: RULE, background: '#fff' }}
                                        >
                                            Your Body Score will appear here once your personalized health report is ready.
                                            {bloodLab?.locked ? (
                                                <p className="mt-3 text-xs text-[#8a8a84]">
                                                    <span className="font-semibold text-[#111111]">{bloodLab.headline}</span>
                                                    {bloodLab.detail ? ` · ${bloodLab.detail}` : ''}
                                                </p>
                                            ) : (
                                                <Link href="/plan/thank-you-spb" className="block mt-3 font-semibold underline" style={{ color: ORANGE }}>
                                                    Complete lab steps →
                                                </Link>
                                            )}
                                        </div>
                                    )}
                        </section>
                        {data.hasUserReport && (
                            <section>
                                {homeReportLoading ? (
                                    <div className="flex items-center justify-center py-16">
                                        <div className="animate-spin rounded-full h-7 w-7 border-2 border-t-transparent" style={{ borderColor: `${ORANGE} transparent ${ORANGE} ${ORANGE}` }} />
                                    </div>
                                ) : homeReportHtml ? (
                                    <UserReportEmbed html={homeReportHtml} skipSections={['cover', '01', '02']} />
                                ) : null}
                            </section>
                        )}
                    </div>
                )}

                {tab === 'kit' && (
                    <div className="space-y-6 md:space-y-8">

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-start">
                            <div id="day1-tracker">
                                <SecLabel>Daily Sachet</SecLabel>
                                <TrackerCard
                                    day1StartDate={day1StartDate}
                                    highlightStart={!day1StartDate && day1Highlight}
                                    onDay1Started={() => onDay1Started?.()}
                                />
                            </div>
                            <div>
                                <SecLabel>30-Day Tracker</SecLabel>
                                <SecTitle>Tap days you completed</SecTitle>
                                <div
                                    className="mt-3 rounded-xl border p-4 md:p-5 bg-white"
                                    style={{ borderColor: RULE }}
                                >
                                    {!day1StartDate ? (
                                        <p className="text-xs text-ink-mid text-center py-6">
                                            Your 30-day tracker will appear here once you start Day 1.
                                        </p>
                                    ) : loadingCalendar ? (
                                        <div className="grid grid-cols-7 gap-2">
                                            {Array.from({ length: 14 }).map((_, i) => (
                                                <div key={i} className="aspect-square rounded-lg bg-slate-100 animate-pulse" />
                                            ))}
                                        </div>
                                    ) : (
                                        <>
                                            <div className="grid grid-cols-7 gap-1.5 md:gap-2">
                                                {calendarDays.map((day) => {
                                                    const targetDate = day.dateKey
                                                        ? new Date(`${day.dateKey}T12:00:00+05:30`)
                                                        : new Date(day1StartDate);
                                                    const isToday = day.day === currentCycleDay;
                                                    const dateLabel = targetDate.toLocaleDateString('en-IN', {
                                                        day: 'numeric',
                                                        month: 'short',
                                                        timeZone: 'Asia/Kolkata',
                                                    });
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={day.day}
                                                            onClick={() =>
                                                                skipMode && day.dateKey
                                                                    ? setDaySkipped(day.dateKey, true)
                                                                    : toggleCalendarDay(day.day)
                                                            }
                                                            className="aspect-square flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] md:text-xs font-semibold border-2 transition-all px-0.5"
                                                            style={
                                                                day.taken
                                                                    ? { background: BLACK, color: '#FFFFFF', borderColor: BLACK }
                                                                    : day.missed
                                                                      ? { background: '#FEF2F2', color: '#B91C1C', borderColor: '#FECACA' }
                                                                      : isToday
                                                                        ? { background: ORANGE_LIGHT, color: ORANGE, borderColor: ORANGE }
                                                                        : { background: '#FFFFFF', color: '#6b7280', borderColor: RULE }
                                                            }
                                                            title={targetDate.toLocaleDateString('en-IN', {
                                                                weekday: 'short',
                                                                day: 'numeric',
                                                                month: 'short',
                                                                year: 'numeric',
                                                            })}
                                                        >
                                                            <span className="font-bold leading-none">{day.day}</span>
                                                            <span className="text-[7px] md:text-[8px] font-medium leading-none opacity-75 truncate max-w-full">
                                                                {dateLabel}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <p className="text-[10px] text-[#8a8a84] mt-3">
                                                Today is day {currentCycleDay} in your current 30-day cycle.
                                            </p>
                                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setSkipMode((v) => !v)}
                                                    className="text-[11px] font-semibold underline"
                                                    style={{ color: skipMode ? ORANGE : '#6b7280' }}
                                                >
                                                    {skipMode ? 'Tap a day to skip it (cancel)' : 'Skip a day'}
                                                </button>
                                                {skippedDates.map((k) => (
                                                    <span
                                                        key={k}
                                                        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] text-[#6b7280]"
                                                        style={{ borderColor: RULE }}
                                                    >
                                                        Skipped{' '}
                                                        {new Date(`${k}T12:00:00+05:30`).toLocaleDateString('en-IN', {
                                                            day: 'numeric',
                                                            month: 'short',
                                                            timeZone: 'Asia/Kolkata',
                                                        })}
                                                        <button
                                                            type="button"
                                                            onClick={() => setDaySkipped(k, false)}
                                                            className="underline"
                                                            style={{ color: ORANGE }}
                                                        >
                                                            undo
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                            {skipMode && (
                                                <p className="text-[10px] text-[#8a8a84] mt-1">
                                                    A skipped day does not count, so every day after it moves back by one.
                                                </p>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        {false && <div>
                            <SecLabel>Today&apos;s stack</SecLabel>
                            <SecTitle>What&apos;s in your plan</SecTitle>
                            <div className="mt-3 space-y-2">
                                {report?.nutrientPlan &&
                                Array.isArray(report.nutrientPlan) &&
                                report.nutrientPlan.length > 0 ? (
                                    report.nutrientPlan.map((nutrient: any, idx: number) => (
                                        <div
                                            key={idx}
                                            className="flex gap-3 items-start rounded-xl border p-4 bg-white"
                                            style={{ borderColor: RULE }}
                                        >
                                            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0" style={{ background: GREY }}>
                                                {nutrient.icon || '💊'}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="text-sm font-semibold text-ink">{nutrient.category}</div>
                                                <div className="text-[11px] text-[#8a8a84] mt-0.5">
                                                    {Array.isArray(nutrient.supplements)
                                                        ? nutrient.supplements.join(', ')
                                                        : ''}
                                                </div>
                                                {nutrient.why && (
                                                    <p className="text-[11px] text-ink-mid mt-2 leading-relaxed">{nutrient.why}</p>
                                                )}
                                            </div>
                                        </div>
                                    ))
                                ) : Array.isArray(report?.nutrientPlan) && report.nutrientPlan.length === 0 ? (
                                    <p className="text-sm text-[#8a8a84]">Supplement cards will appear when your clinician finalizes the stack.</p>
                                ) : report?.nutrientPlan ? (
                                    <p className="text-sm text-[#8a8a84]">
                                        Open your{' '}
                                        <Link href="/api/report/download" className="font-semibold underline" style={{ color: ORANGE }} target="_blank">
                                            full plan PDF
                                        </Link>{' '}
                                        for detailed supplement guidance.
                                    </p>
                                ) : (
                                    <p className="text-sm text-[#8a8a84]">Your supplement details will show here with your report.</p>
                                )}
                            </div>
                        </div>}

                        {false && <div>
                            <SecLabel>Symptom log</SecLabel>
                            <SecTitle>Observations & side effects</SecTitle>
                            <div className="mt-3 flex gap-2">
                                <input
                                    value={symptomInput}
                                    onChange={(e) => setSymptomInput(e.target.value)}
                                    placeholder="e.g. mild nausea after omega-3…"
                                    className="flex-1 min-w-0 rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                                    style={{ borderColor: RULE, background: '#fff' }}
                                    onFocus={(e) => { e.target.style.borderColor = BLACK; }}
                                    onBlur={(e) => { e.target.style.borderColor = RULE; }}
                                />
                                <button
                                    type="button"
                                    onClick={addSymptom}
                                    className="shrink-0 rounded-xl text-white px-4 py-2.5 text-sm font-semibold hover:opacity-90 transition"
                                    style={{ background: BLACK }}
                                >
                                    Add
                                </button>
                            </div>
                            <div className="mt-3 space-y-2">
                                {symptoms.length === 0 ? (
                                    <p className="text-[11px] text-[#8a8a84] text-center py-4">
                                        No entries yet. Log anything your clinician should know.
                                    </p>
                                ) : (
                                    symptoms.map((s) => (
                                        <div
                                            key={s.id}
                                            className="flex justify-between gap-3 items-center rounded-lg border px-3 py-2.5 text-sm bg-white"
                                            style={{ borderColor: RULE }}
                                        >
                                            <span className="text-ink">{s.text}</span>
                                            <span className="text-[10px] text-[#8a8a84] shrink-0">{s.at}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <section className="md:col-span-2">
                                <SecLabel>Kit Progress</SecLabel>
                                <div className="rounded-xl border p-4 md:p-5 bg-white" style={{ borderColor: RULE }}>
                                    <div className="flex justify-between gap-3 items-start mb-3">
                                        <div>
                                            <div className="text-sm font-semibold text-ink">Current cycle</div>
                                            <div className="text-[11px] text-[#8a8a84] mt-0.5">
                                                {day1StartDate ? `Day ${currentCycleDay} of 30` : 'Not started yet'}
                                            </div>
                                        </div>
                                        {nextReview && (
                                            <div className="text-[11px] font-medium whitespace-nowrap" style={{ color: ORANGE }}>
                                                Next review:{' '}
                                                {nextReview.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                            </div>
                                        )}
                                    </div>
                                    <div className="h-1.5 rounded-full overflow-hidden mb-1" style={{ background: RULE }}>
                                        <div className="h-full rounded-full transition-all" style={{ width: `${kitProgressPct}%`, background: ORANGE }} />
                                    </div>
                                    <div className="flex justify-between text-[10px] text-[#8a8a84]">
                                        <span>Day 1</span><span>Day 30</span>
                                    </div>
                                </div>
                            </section>

                            <section>
                                <SecLabel>Compliance Streak</SecLabel>
                                <div className="rounded-xl border px-4 py-3.5 flex items-center gap-4 bg-white h-[calc(100%-28px)]" style={{ borderColor: RULE }}>
                                    <div className="font-dash-serif text-4xl leading-none" style={{ color: BLACK }}>{streak}</div>
                                    <div className="text-sm font-semibold text-[#111111]">Day streak</div>
                                </div>
                            </section>

                            <section>
                                <SecLabel>Recalibration</SecLabel>
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="rounded-xl border p-3 bg-white" style={{ borderColor: RULE }}>
                                        <div className="font-dash-serif text-2xl leading-none" style={{ color: BLACK }}>{daysToRecal ?? '—'}</div>
                                        <div className="text-[9px] text-[#8a8a84] mt-1">days left</div>
                                        <div className="text-[10px] font-medium mt-1.5">Monthly</div>
                                    </div>
                                    <div className="rounded-xl border p-3 bg-white" style={{ borderColor: RULE }}>
                                        <div className="font-dash-serif text-2xl leading-none" style={{ color: BLACK }}>{quarterlyDays ?? '—'}</div>
                                        <div className="text-[9px] text-[#8a8a84] mt-1">days approx.</div>
                                        <div className="text-[10px] font-medium mt-1.5">Quarterly</div>
                                    </div>
                                </div>
                            </section>
                        </div>

                        <section>
                            <SecLabel>Monthly Score Progress</SecLabel>
                            <div className="rounded-xl border p-4 md:p-5 bg-white" style={{ borderColor: RULE }}>
                                <div className="flex items-end gap-1.5 md:gap-2 pt-1">
                                    {chartMonths.map((m) => {
                                        const barH = m.val != null ? Math.max(10, Math.round((m.val / 100) * 56)) : 3;
                                        const cur = m.val != null;
                                        return (
                                            <div key={m.key} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                                                <span className={`text-[9px] font-semibold tabular-nums ${cur ? 'text-ink-mid' : 'text-[#8a8a84]/50'}`}>
                                                    {cur ? m.val : '—'}
                                                </span>
                                                <div className="w-full h-14 flex flex-col justify-end">
                                                    <div className="w-full rounded-t transition-all" style={{ height: barH, background: cur ? BLACK : RULE }} />
                                                </div>
                                                <span className="text-[9px] font-semibold" style={{ color: cur ? ORANGE : '#8a8a84' }}>{m.label}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                                <p className="text-[10px] text-[#8a8a84] mt-3 text-center">Scores update after each 30-day recalibration</p>
                            </div>
                        </section>

                        {data.paidKitStack && (data.paidKitStack.mandatory.length > 0 || data.paidKitStack.optional.length > 0) && (
                            <div>
                                <SecLabel>Your kit</SecLabel>
                                <SecTitle>Supplements you chose &amp; paid for</SecTitle>
                                <div className="mt-3 space-y-2">
                                    {data.paidKitStack.mandatory.map((item, idx) => (
                                        <div
                                            key={`m-${item.skuCode || idx}`}
                                            className="flex gap-3 items-start rounded-xl border p-4 bg-white"
                                            style={{ borderColor: RULE }}
                                        >
                                            <div
                                                className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0"
                                                style={{ background: GREY }}
                                            >
                                                💊
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <div className="text-sm font-semibold text-ink">{item.name}</div>
                                                    {item.dosagePerDay && (
                                                        <span className="text-[11px] font-medium" style={{ color: ORANGE }}>
                                                            {item.dosagePerDay}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.subText && (
                                                    <p className="text-[11px] text-ink-mid mt-1 leading-relaxed">{item.subText}</p>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                    {data.paidKitStack.optional.map((item, idx) => (
                                        <div
                                            key={`o-${item.skuCode || idx}`}
                                            className="flex gap-3 items-start rounded-xl border p-4 bg-white"
                                            style={{ borderColor: RULE }}
                                        >
                                            <div
                                                className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0"
                                                style={{ background: ORANGE_LIGHT }}
                                            >
                                                ➕
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <div className="text-sm font-semibold text-ink">{item.name}</div>
                                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0" style={{ background: ORANGE_LIGHT, color: ORANGE }}>
                                                        Add-on
                                                    </span>
                                                    {item.dosagePerDay && (
                                                        <span className="text-[11px] font-medium" style={{ color: ORANGE }}>
                                                            {item.dosagePerDay}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.subText && (
                                                    <p className="text-[11px] text-ink-mid mt-1 leading-relaxed">{item.subText}</p>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {tab === 'health' && (
                    <div className="space-y-6 md:space-y-8">
                        <section>
                            <SecLabel>Biological observations</SecLabel>
                            {deficiencies.length > 0 ? (
                                <div className="space-y-2">
                                    {deficiencies.map((d: any, i: number) => {
                                        const sev = d.severity as string;
                                        const styles =
                                            sev === 'high'
                                                ? { bg: ORANGE_LIGHT, border: `${ORANGE}33`, strong: ORANGE }
                                                : sev === 'moderate'
                                                  ? { bg: GREY, border: RULE, strong: BLACK }
                                                  : { bg: GREY, border: RULE, strong: BLACK };
                                        return (
                                            <div
                                                key={i}
                                                className="rounded-xl p-3.5 flex gap-2.5 items-start"
                                                style={{
                                                    background: styles.bg,
                                                    border: `1px solid ${styles.border}`,
                                                }}
                                            >
                                                <span className="text-base shrink-0">
                                                    {sev === 'high' ? '⚠️' : sev === 'moderate' ? 'ℹ️' : '✓'}
                                                </span>
                                                <div className="text-xs leading-relaxed text-ink-mid min-w-0">
                                                    <strong className="text-sm block mb-0.5" style={{ color: styles.strong }}>
                                                        {d.name}
                                                    </strong>
                                                    {d.description || d.explanation}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="text-sm text-[#8a8a84]">
                                    Insights from your labs will appear here after your report is generated.
                                </p>
                            )}
                        </section>

                        <div className="h-px" style={{ background: RULE }} />

                        <section>
                            <SecLabel>Dietary guidance</SecLabel>
                            <SecTitle>From your health profile</SecTitle>
                            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="rounded-xl border p-3 bg-white" style={{ borderColor: RULE }}>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={{ color: GREEN }}>
                                        Prioritise
                                    </div>
                                    <p className="text-[11px] text-ink-mid leading-relaxed">
                                        {data.secondaryResponses?.diet?.priorities ||
                                            'Balanced meals, protein with each meal, and fibre-rich foods support your plan.'}
                                    </p>
                                </div>
                                <div className="rounded-xl border p-3 bg-white" style={{ borderColor: RULE }}>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-red-700 mb-2">
                                        Reduce
                                    </div>
                                    <p className="text-[11px] text-ink-mid leading-relaxed">
                                        {data.secondaryResponses?.diet?.avoidances ||
                                            'Limit ultra-processed foods and late heavy meals where possible.'}
                                    </p>
                                </div>
                                <div className="rounded-xl border p-3 bg-white" style={{ borderColor: RULE }}>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={{ color: BLACK }}>
                                        Lifestyle
                                    </div>
                                    <p className="text-[11px] text-ink-mid leading-relaxed">
                                        Activity: {data.secondaryResponses?.activity?.activityLevel || '—'} · Sleep:{' '}
                                        {data.secondaryResponses?.lifestyle?.sleepDuration || '—'}
                                    </p>
                                </div>
                                <div className="rounded-xl border p-3 bg-white" style={{ borderColor: RULE }}>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={{ color: ORANGE }}>
                                        Timing
                                    </div>
                                    <p className="text-[11px] text-ink-mid leading-relaxed">
                                        Follow the timing on your sachet labels and the My Kit tab for best absorption.
                                    </p>
                                </div>
                            </div>
                        </section>

                        <section>
                            <SecLabel>Improvement outlook</SecLabel>
                            <div className="space-y-2">
                                {[
                                    {
                                        n: 1,
                                        label: 'Weeks 1–3',
                                        title: 'Foundation',
                                        desc: 'Your body adapts to the stack. Sleep and digestion often shift first.',
                                        active: true,
                                    },
                                    {
                                        n: 2,
                                        label: 'Weeks 4–6',
                                        title: 'Stabilisation',
                                        desc: 'Nutrient stores build; energy and inflammation markers tend to respond.',
                                        active: false,
                                    },
                                    {
                                        n: 3,
                                        label: 'Weeks 7–12',
                                        title: 'Measurable outcomes',
                                        desc: 'Follow-up labs and Body Score recalibration reflect sustained compliance.',
                                        active: false,
                                    },
                                ].map((ph) => (
                                    <div
                                        key={ph.n}
                                        className="flex gap-3 rounded-xl border p-4 bg-white"
                                        style={{ borderColor: RULE }}
                                    >
                                        <div
                                            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 text-white"
                                            style={{ background: ph.active ? BLACK : '#DDD', color: ph.active ? '#FFFFFF' : '#8a8a84' }}
                                        >
                                            {ph.n}
                                        </div>
                                        <div>
                                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8a84]">
                                                {ph.label}
                                            </div>
                                            <div className="text-sm font-semibold text-ink mt-0.5">{ph.title}</div>
                                            <p className="text-[11px] text-ink-mid mt-1 leading-relaxed">{ph.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </div>
                )}

                {tab === 'account' && (
                    <div className="space-y-6 md:space-y-8 max-w-3xl mx-auto lg:max-w-none lg:grid lg:grid-cols-2 lg:gap-8 lg:items-start">
                        <div className="space-y-6">
                            <div className="text-white rounded-2xl p-6 flex gap-4 items-center" style={{ background: BLACK }}>
                                <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center font-dash-serif text-2xl shrink-0">
                                    {initials(data.userName)}
                                </div>
                                <div className="min-w-0">
                                    <div className="font-dash-serif text-xl truncate">{data.userName}</div>
                                    <div className="font-dash-mono text-[10px] text-white/50 mt-1">Member</div>
                                    <div className="text-[11px] text-white/70 mt-1">Personalized clinical plan</div>
                                </div>
                            </div>

                            <div className="rounded-xl border bg-white overflow-hidden" style={{ borderColor: RULE }}>
                                {[
                                    ['Primary goal', data.quizResponses?.primary_goal || data.quizResponses?.goals?.primary || data.quizResponses?.primaryGoal || '—'],
                                    ['Diet type', data.quizResponses?.dietType || data.quizResponses?.diet || data.quizResponses?.dietaryPreference || data.secondaryResponses?.diet?.dietType || '—'],
                                    ['Activity', data.quizResponses?.dailyActivityLevel || data.quizResponses?.activityLevel || data.quizResponses?.occupation || data.quizResponses?.activity || data.secondaryResponses?.activity?.activityLevel || '—'],
                                ].map(([k, v]) => (
                                    <div
                                        key={k as string}
                                        className="flex justify-between gap-4 px-4 py-3 border-b text-sm"
                                        style={{ borderColor: RULE }}
                                    >
                                        <span className="text-[#8a8a84]">{k}</span>
                                        <span className="font-medium text-ink text-right truncate max-w-[55%]">{v}</span>
                                    </div>
                                ))}
                                <div
                                    className="flex justify-between gap-4 px-4 py-3 text-sm"
                                    style={{ borderColor: RULE }}
                                >
                                    <span className="text-[#8a8a84]">Mobile</span>
                                    <div className="flex flex-col items-end gap-1 min-w-0 max-w-[55%]">
                                        <span className="font-medium text-ink text-right truncate w-full">
                                            {displayPhoneNumber || '—'}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setShowChangePhoneModal(true)}
                                            className="text-[11px] font-semibold hover:underline shrink-0"
                                            style={{ color: ORANGE }}
                                        >
                                            Change phone number
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="rounded-xl border bg-white overflow-hidden" style={{ borderColor: RULE }}>
                                <div className="flex items-start justify-between gap-3 px-4 py-3.5">
                                    <div className="min-w-0">
                                        <div className="text-sm font-semibold text-ink">WhatsApp reminders</div>
                                        <p className="text-[11px] text-[#8a8a84] mt-1 leading-relaxed">
                                            Medicine reminders and daily adherence check-ins on WhatsApp. Turn off to pause all WhatsApp reminder messages.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={whatsappRemindersOn}
                                        aria-label="WhatsApp reminders"
                                        onClick={toggleWhatsappReminders}
                                        disabled={remindersSaving}
                                        className="shrink-0 relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-60"
                                        style={{ background: whatsappRemindersOn ? BLACK : '#D9D9D9' }}
                                    >
                                        <span
                                            className="inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform"
                                            style={{ transform: whatsappRemindersOn ? 'translateX(21px)' : 'translateX(3px)' }}
                                        />
                                    </button>
                                </div>
                                <p className="px-4 pb-3 -mt-0.5 text-[10px] text-[#8a8a84]">
                                    {whatsappRemindersOn
                                        ? "On — you'll keep getting your scheduled WhatsApp reminders."
                                        : 'Off — no WhatsApp reminders will be sent to you.'}
                                </p>
                            </div>

                            {showKitPayment && data.ipdStack ? (
                                <div>
                                    <SecLabel>Kit payment</SecLabel>
                                    <div
                                        className="rounded-xl border mt-1 overflow-hidden"
                                        style={{ borderColor: '#DDD' }}
                                    >
                                        <div
                                            className="flex items-center gap-2 px-4 py-3"
                                            style={{ background: GREY, borderBottom: `1px solid #DDD` }}
                                        >
                                            <div
                                                className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                                                style={{ background: BLACK }}
                                                aria-hidden
                                            >
                                                ✓
                                            </div>
                                            <span className="text-xs font-semibold text-[#111111]">
                                                Plan approved by your doctor
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 px-4 py-3.5 bg-white">
                                            <div>
                                                <div className="text-[10px] text-[#8a8a84]">
                                                    {data.ipdStack.mandatory.length} core
                                                    {data.ipdStack.optional.length > 0
                                                        ? ` + ${data.ipdStack.optional.length} optional`
                                                        : ''}{' '}
                                                    · 30-day kit
                                                </div>
                                                {data.mandatoryBasePrice != null && (
                                                    <div className="mt-0.5">
                                                        <span className="font-dash-serif text-lg text-[#111111]">
                                                            {data.flatMonthlyPrice ? 'this month ' : 'from '}
                                                            {new Intl.NumberFormat('en-IN', {
                                                                style: 'currency',
                                                                currency: 'INR',
                                                                maximumFractionDigits: 0,
                                                            }).format(data.mandatoryBasePrice)}
                                                        </span>
                                                        {!!data.optionalAddonsTotal && (
                                                            <span className="text-[10px] text-[#8a8a84]">
                                                                {' '}+{' '}
                                                                {new Intl.NumberFormat('en-IN', {
                                                                    style: 'currency',
                                                                    currency: 'INR',
                                                                    maximumFractionDigits: 0,
                                                                }).format(data.optionalAddonsTotal)}{' '}
                                                                for add-ons
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setShowPlanModal(true)}
                                                className="shrink-0 rounded-xl py-2 px-3.5 text-sm font-semibold text-white transition hover:opacity-90"
                                                style={{ background: BLACK }}
                                            >
                                                Review &amp; Pay
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ) : showKitPayment && !data.ipdStack ? (
                                <div>
                                    <SecLabel>Kit payment</SecLabel>
                                    <div
                                        className="rounded-xl border mt-1 overflow-hidden bg-white"
                                        style={{ borderColor: '#DDD' }}
                                    >
                                        <div
                                            className="flex items-center gap-2 px-4 py-3"
                                            style={{ background: GREY, borderBottom: `1px solid #DDD` }}
                                        >
                                            <div
                                                className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                                                style={{ background: BLACK }}
                                                aria-hidden
                                            >
                                                ✓
                                            </div>
                                            <span className="text-xs font-semibold text-[#111111]">
                                                Plan approved by your doctor
                                            </span>
                                        </div>
                                        <div className="px-4 py-3.5">
                                            <p className="text-xs text-[#8a8a84] mb-2">Your payment link is ready</p>
                                            <KitPaymentButton
                                                amountInr={kitAmount ?? 0}
                                                userName={data.userName}
                                                phoneNumber={data.phoneNumber ?? ''}
                                                tierLabel={kitTier}
                                                onSuccess={() => {
                                                    setPaymentSuccessModal(true);
                                                    window.setTimeout(() => {
                                                        setPaymentSuccessModal(false);
                                                        onPaymentSuccess?.();
                                                    }, 2800);
                                                }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        <div className="space-y-6">
                            <div>
                                <SecLabel>Reports</SecLabel>
                                <div className="space-y-2 mt-1">
                                    {data.hasUserReport && (
                                        <Link
                                            href="/report/user-report"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center gap-3 rounded-xl border p-4 bg-white transition-colors hover:border-[#111111]/30"
                                            style={{ borderColor: RULE }}
                                        >
                                            <span className="text-xl">📋</span>
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-semibold text-ink">Your health report</div>
                                                <div className="text-[11px] text-[#8a8a84]">Full personalised report</div>
                                            </div>
                                            <span className="text-[#8a8a84]">↗</span>
                                        </Link>
                                    )}
                                    <div
                                        className="rounded-xl p-4 border"
                                        style={
                                            bloodLab?.locked
                                                ? { background: GREY, borderColor: '#DDD' }
                                                : { background: ORANGE_LIGHT, borderColor: `${ORANGE}44` }
                                        }
                                    >
                                        {bloodLab?.locked ? (
                                            <>
                                                <div className="text-sm font-semibold text-[#111111]">{bloodLab.headline}</div>
                                                <p className="text-xs text-ink-mid mt-1 leading-relaxed">{bloodLab.detail}</p>
                                                {bloodLab.updatedAt ? (
                                                    <p className="text-[10px] text-[#8a8a84] mt-2">
                                                        Updated{' '}
                                                        {new Date(bloodLab.updatedAt).toLocaleString(undefined, {
                                                            month: 'short',
                                                            day: 'numeric',
                                                            hour: '2-digit',
                                                            minute: '2-digit',
                                                        })}
                                                    </p>
                                                ) : null}
                                                {bloodLab.canReschedule && !bloodLab.reportUrl && (
                                                    <>
                                                        {movedSlot && (
                                                            <p className="text-xs font-semibold text-[#1B5E3F] mt-2">
                                                                Moved to {movedSlot.date}, {movedSlot.time}. We will confirm on WhatsApp.
                                                            </p>
                                                        )}
                                                        <RescheduleCollection
                                                            currentDate={movedSlot?.date ?? bloodLab.requestedDate ?? null}
                                                            currentTime={movedSlot?.time ?? bloodLab.requestedTime ?? null}
                                                            onMoved={(date, time) => setMovedSlot({ date, time })}
                                                        />
                                                    </>
                                                )}
                                                {bloodLab.reportUrl ? (
                                                    <a
                                                        href={bloodLab.reportUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
                                                        style={{ background: BLACK }}
                                                    >
                                                        📄 View Blood Report
                                                    </a>
                                                ) : (
                                                    <p className="text-[11px] text-[#8a8a84] mt-3">
                                                        Need help? Contact support — you already have an active lab submission.
                                                    </p>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                <div className="text-sm font-semibold" style={{ color: ORANGE }}>Upload or schedule</div>
                                                <p className="text-xs mt-1 leading-relaxed" style={{ color: `${ORANGE}bb` }}>
                                                    Keep your blood work up to date so your plan stays accurate.
                                                </p>
                                                <Link
                                                    href="/plan/thank-you-spb"
                                                    className="mt-3 block text-center rounded-lg py-2.5 text-sm font-semibold text-white hover:opacity-90 transition"
                                                    style={{ background: BLACK }}
                                                >
                                                    Blood test →
                                                </Link>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div>
                                <SecLabel>FAQ</SecLabel>
                                <div className="space-y-1.5 mt-1">
                                    {[
                                        {
                                            id: '1',
                                            q: 'What happens at Day 30 recalibration?',
                                            a: 'You receive a short check-in. Based on your responses and adherence, your stack can be adjusted for the next month.',
                                        },
                                        {
                                            id: '2',
                                            q: 'Can I skip a day?',
                                            a: 'Occasional missed days happen. Do not double-dose; resume your normal schedule and aim for strong monthly adherence.',
                                        },
                                        {
                                            id: '3',
                                            q: 'What if I have side effects?',
                                            a: 'Use the symptom log on My Kit and book a consultation if something persists or worries you.',
                                        },
                                    ].map((item) => (
                                        <div
                                            key={item.id}
                                            className="rounded-xl border bg-white overflow-hidden"
                                            style={{ borderColor: RULE }}
                                        >
                                            <button
                                                type="button"
                                                className="w-full text-left px-4 py-3 flex justify-between gap-2 items-center text-sm font-medium text-ink"
                                                onClick={() => setFaqOpen(faqOpen === item.id ? null : item.id)}
                                            >
                                                {item.q}
                                                <span className="text-[#8a8a84]">{faqOpen === item.id ? '▴' : '▾'}</span>
                                            </button>
                                            {faqOpen === item.id && (
                                                <div
                                                    className="px-4 pb-3 text-xs text-ink-mid leading-relaxed border-t pt-3"
                                                    style={{ borderColor: RULE }}
                                                >
                                                    {item.a}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <div
                className="fixed bottom-0 left-0 right-0 z-[95] border-t bg-white/95 backdrop-blur-sm py-3 px-4 md:px-8"
                style={{ borderColor: RULE }}
            >
                <div className="max-w-6xl mx-auto flex gap-2">
                    {/* Chat on WhatsApp — half the bar beside Review & confirm, 50%/25% beside Review & Pay, full width otherwise */}
                    <div
                        className={
                            needsKitConfirmation || recalibrationOpen
                                ? 'w-1/2 shrink-0'
                                : showKitPayment
                                  ? 'w-1/2 sm:w-1/4 shrink-0'
                                  : 'w-full'
                        }
                    >
                        <a
                            href="https://wa.me/919536199000"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex w-full h-full items-center justify-center gap-2 rounded-xl border-2 py-3 text-sm font-semibold transition-colors hover:opacity-90"
                            style={{ borderColor: ORANGE, color: ORANGE }}
                        >
                            <span className="hidden sm:inline">Chat on WhatsApp</span>
                            <span className="sm:hidden">WhatsApp</span>
                        </a>
                    </div>

                    {/* Review and confirm — the package already covered the first kit, so this asks for a yes and an address, not money */}
                    {needsKitConfirmation && (
                        <button
                            type="button"
                            className="flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition hover:opacity-90"
                            style={{ background: BLACK }}
                            onClick={() => setShowPlanModal(true)}
                        >
                            <span className="hidden sm:inline">Review and confirm supplements</span>
                            <span className="sm:hidden">Review &amp; confirm</span>
                        </button>
                    )}

                    {/* Monthly check-in — opens on day 21 of the kit; its answers rebuild the next month's plan */}
                    {recalibrationOpen && recalibration?.cycleNumber && !needsKitConfirmation && (
                        <a
                            href="/recalibrate"
                            className="flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition hover:opacity-90"
                            style={{ background: BLACK }}
                        >
                            <span className="hidden sm:inline">
                                {recalibration.phase === 'in_progress'
                                    ? `Continue your Month ${recalibration.cycleNumber} check-in`
                                    : `Month ${recalibration.cycleNumber} · Start your check-in`}
                            </span>
                            <span className="sm:hidden">
                                {recalibration.phase === 'in_progress' ? 'Continue check-in' : `Month ${recalibration.cycleNumber} check-in`}
                            </span>
                        </a>
                    )}

                    {/* Review & Pay — Month 1 unpaid, or the next month once its rebuilt plan is released */}
                    {showKitPayment && !needsKitConfirmation && (
                        <button
                            type="button"
                            className="flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition hover:opacity-90"
                            style={{ background: BLACK }}
                            onClick={() => setShowPlanModal(true)}
                        >
                            {paymentCycleMonth > 1 ? `Month ${paymentCycleMonth} · Review & Pay` : 'Review & Pay'}
                        </button>
                    )}
                </div>
            </div>

            {showPlanModal && data.ipdStack && (
                <PlanReviewModal
                    ipdStack={data.ipdStack}
                    userName={data.userName}
                    phoneNumber={data.phoneNumber ?? ''}
                    email={data.email}
                    addressPrefill={data.checkoutAddressPrefill}
                    foundersDiscount={!needsKitConfirmation && paymentCycleMonth === 1 && data.foundersDiscount}
                    // The package order counts as a paid kit, which would label this "Month 2"; confirming
                    // the first kit is always month one.
                    cycleMonth={needsKitConfirmation ? 1 : paymentCycleMonth}
                    mode={needsKitConfirmation ? 'confirm' : 'pay'}
                    onClose={() => setShowPlanModal(false)}
                    onPaymentSuccess={() => {
                        setShowPlanModal(false);
                        setPaymentSuccessModal(true);
                        window.setTimeout(() => {
                            setPaymentSuccessModal(false);
                            onPaymentSuccess?.();
                        }, 2800);
                    }}
                />
            )}

            {showChangePhoneModal && (
                <ChangePhoneModal
                    currentPhoneNumber={displayPhoneNumber}
                    onClose={() => setShowChangePhoneModal(false)}
                    onSuccess={async (phoneNumber) => {
                        setDisplayPhoneNumber(phoneNumber);
                        setShowChangePhoneModal(false);
                        await onPhoneChanged?.(phoneNumber);
                    }}
                />
            )}

            {paymentSuccessModal && (
                <div
                    className="modal-overlay fixed inset-0 z-[110] flex items-center justify-center bg-[rgba(26,26,24,0.52)] backdrop-blur-[3px] p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="pay-success-title"
                >
                    <div
                        className="modal-card w-full max-w-sm rounded-2xl border bg-white p-7 shadow-2xl text-center"
                        style={{ borderColor: RULE }}
                    >
                        <div
                            className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full text-2xl text-white"
                            style={{ background: BLACK }}
                            aria-hidden
                        >
                            ✓
                        </div>
                        <p id="pay-success-title" className="font-dash-serif text-2xl text-[#111111]">
                            Payment confirmed
                        </p>
                        <p className="mt-2 text-sm text-ink-mid leading-relaxed">
                            Your personalized 30-day kit is being prepared. We&apos;ll notify you once it&apos;s dispatched.
                        </p>
                        <div className="mt-5 flex items-center justify-center gap-1.5" aria-hidden>
                            <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: ORANGE, animationDelay: '0ms' }} />
                            <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: ORANGE, animationDelay: '150ms' }} />
                            <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: ORANGE, animationDelay: '300ms' }} />
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}
