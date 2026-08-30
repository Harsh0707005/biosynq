import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
    QuestionnaireExportMeta,
    QuestionnaireExportRow,
} from '@/lib/quiz/questionnaireExportRows';

// ── Shared helpers ─────────────────────────────────────────────────────────────

function fmt(isoDate: string | null | undefined): string {
    if (!isoDate) return '—';
    return new Date(isoDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtDt(isoDate: string | null | undefined): string {
    if (!isoDate) return '—';
    return new Date(isoDate).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
}

function cap(s: string): string {
    return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── PDF builder base ──────────────────────────────────────────────────────────

interface DocCtx {
    doc: jsPDF;
    PW: number;
    PH: number;
    L: number;
    R: number;
    CW: number;
    FOOT_Y: number;
    y: number;
    now: string;
}

function initDoc(title: string, subtitle: string): DocCtx {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const PW = doc.internal.pageSize.getWidth();
    const PH = doc.internal.pageSize.getHeight();
    const L = 16, R = 16, CW = PW - L - R;
    const FOOT_Y = PH - 10;
    const now = new Date().toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' });

    // Cover header bar
    doc.setFillColor(13, 148, 136);
    doc.rect(0, 0, PW, 38, 'F');
    doc.setFillColor(20, 184, 166);
    doc.rect(0, 34, PW, 4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text(title, L, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(204, 251, 241);
    doc.text(subtitle, L, 30);

    // Meta box
    let y = 48;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(L, y, CW, 16, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Generated', L + 6, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(now, L + 30, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('Platform', L + 6, y + 13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Uveraa · Admin Dashboard', L + 30, y + 13);

    y += 22;
    doc.setTextColor(15, 23, 42);

    return { doc, PW, PH, L, R, CW, FOOT_Y, y, now };
}

function addFooters(ctx: DocCtx, fileName: string) {
    const { doc, PW, PH, now } = ctx;
    const total = (doc.internal as unknown as { pages: unknown[] }).pages.length - 1;
    for (let i = 1; i <= total; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`${fileName} · Generated ${now}`, 16, PH - 6);
        doc.text(`Page ${i} of ${total}`, PW - 16, PH - 6, { align: 'right' });
    }
}

function tbl(
    ctx: DocCtx,
    head: string[][],
    body: (string | { content: string; styles?: Record<string, unknown> })[][],
    colWidths: number[],
) {
    autoTable(ctx.doc, {
        startY: ctx.y,
        margin: { left: ctx.L, right: ctx.R, bottom: 18 },
        head,
        body: body as unknown as string[][],
        styles: {
            fontSize: 7,
            cellPadding: { top: 2, bottom: 2, left: 3, right: 3 },
            overflow: 'linebreak',
            valign: 'middle',
            textColor: [30, 41, 59],
            lineColor: [226, 232, 240],
            lineWidth: 0.15,
        },
        headStyles: {
            fillColor: [241, 245, 249],
            textColor: [71, 85, 105],
            fontStyle: 'bold',
            fontSize: 7,
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: Object.fromEntries(colWidths.map((w, i) => [i, { cellWidth: w }])),
        theme: 'grid',
    });
    ctx.y = ((ctx.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? ctx.y) + 5;
}

function sectionBadge(ctx: DocCtx, title: string) {
    if (ctx.y + 14 > ctx.FOOT_Y - 12) { ctx.doc.addPage(); ctx.y = ctx.L; }
    ctx.doc.setFillColor(20, 184, 166);
    ctx.doc.rect(ctx.L, ctx.y, ctx.CW, 8, 'F');
    ctx.doc.setFont('helvetica', 'bold');
    ctx.doc.setFontSize(9);
    ctx.doc.setTextColor(255, 255, 255);
    ctx.doc.text(title, ctx.L + 4, ctx.y + 5.5);
    ctx.y += 12;
    ctx.doc.setTextColor(15, 23, 42);
}

// ── 1. Overview ───────────────────────────────────────────────────────────────

interface OverviewMetric {
    total: number;
    recentDay: number;
    recentWeek: number;
}

export interface OverviewStats {
    users: { total: number; recentDay: number; recentWeek: number };
    orders: { total: number; pending: number; completed: number; revenue: number };
    bloodTests: { pending: number; scheduled: number; completed: number };
    ipds: { total: number; active: number };
    waitlist: { total: number };
    lastSteps: {
        leads: OverviewMetric;
        questionnaireFilled: OverviewMetric;
        bloodWorkScheduled: OverviewMetric;
        ipdDoctorApproval: OverviewMetric;
        adminApproval: OverviewMetric;
        releasedToUser: OverviewMetric;
        paidUsers: OverviewMetric;
        month1Users: OverviewMetric;
        month2Users: OverviewMetric;
    };
}

export function exportOverviewPdf(stats: OverviewStats): void {
    const ctx = initDoc('Platform Overview', 'Uveraa · Admin Dashboard');

    sectionBadge(ctx, 'Total Users');
    tbl(ctx, [['Total', 'Last Day', 'Last 7 Days']], [[
        String(stats.users.total),
        `+${stats.users.recentDay}`,
        `+${stats.users.recentWeek}`,
    ]], [60, 59, 59]);

    const rows: Array<[string, OverviewMetric]> = [
        ['Leads', stats.lastSteps.leads],
        ["Q'aire Filled", stats.lastSteps.questionnaireFilled],
        ['BW Scheduled', stats.lastSteps.bloodWorkScheduled],
        ['IPD / Doctor Approval', stats.lastSteps.ipdDoctorApproval],
        ['Admin Approval', stats.lastSteps.adminApproval],
        ['Released to User', stats.lastSteps.releasedToUser],
        ['Paid Users', stats.lastSteps.paidUsers],
        ['Month 1 Users', stats.lastSteps.month1Users],
        ['Month 2 Users', stats.lastSteps.month2Users],
    ];
    sectionBadge(ctx, 'User Last Steps');
    tbl(ctx, [['Last Step', 'Total', 'Last Day', 'Last 7 Days']], rows.map(([label, metric]) => [
        label,
        String(metric.total),
        `+${metric.recentDay}`,
        `+${metric.recentWeek}`,
    ]), [70, 36, 36, 36]);

    const fileName = `overview-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 1b. Overview segment drill-down ───────────────────────────────────────────

export interface SegmentUserExport {
    id: string;
    name: string;
    phoneNumber: string;
    email: string | null;
    uvPatientId: string | null;
    statusLabel: string;
    reachedAt: string;
    createdAt: string;
}

export function exportSegmentUsersPdf(
    segmentLabel: string,
    rangeLabel: string,
    users: SegmentUserExport[],
    fileSlug: string,
): void {
    const ctx = initDoc(segmentLabel, `Uveraa · Admin Overview · ${rangeLabel}`);
    sectionBadge(ctx, `${segmentLabel} (${users.length})`);
    tbl(
        ctx,
        [['Name', 'Phone', 'Email', 'Patient ID', 'Journey', 'Reached', 'Joined']],
        users.map((u) => [
            u.name || '—',
            u.phoneNumber,
            u.email || '—',
            u.uvPatientId || '—',
            u.statusLabel,
            fmtDt(u.reachedAt),
            fmt(u.createdAt),
        ]),
        [28, 24, 38, 20, 24, 24, 20],
    );
    const fileName = `${fileSlug}-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 2. Ops ────────────────────────────────────────────────────────────────────

export interface OpsOrderExport {
    id: string;
    uvOrderId: string | null;
    status: string;
    amount: number;
    trackingNumber: string | null;
    labelPrinted: boolean;
    dispatchedAt: string | null;
    deliveryDate: string | null;
    createdAt: string;
    user: { name: string; phoneNumber: string };
}

export function exportOpsPdf(orders: OpsOrderExport[]): void {
    const ctx = initDoc('Ops — Orders', `${orders.length} orders`);
    sectionBadge(ctx, `Orders (${orders.length})`);
    tbl(
        ctx,
        [['UV Order ID', 'Patient', 'Phone', 'Status', 'Amount', 'Tracking', 'Dispatched', 'Created']],
        orders.map((o) => [
            o.uvOrderId || o.id.slice(0, 8),
            o.user.name,
            o.user.phoneNumber,
            cap(o.status),
            `₹${o.amount.toLocaleString('en-IN')}`,
            o.trackingNumber || '—',
            fmt(o.dispatchedAt),
            fmt(o.createdAt),
        ]),
        [24, 28, 24, 22, 16, 22, 22, 20],
    );
    const fileName = `ops-orders-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 3. Users ──────────────────────────────────────────────────────────────────

export interface UserExport {
    id: string;
    name: string;
    phoneNumber: string;
    age: number | null;
    gender: string | null;
    hasCompletedOnboarding: boolean;
    hasCompletedQuiz: boolean;
    createdAt: string;
    journeyStatus?: string;
    journeyStatusLabel?: string;
    stuckQuestionnaireLabel?: string | null;
    latestOrder: { status: string; amount: number } | null;
    latestBloodReport: { status: string; reportType: string } | null;
    latestIPD: { state: string } | null;
}

export function exportUsersPdf(users: UserExport[]): void {
    const ctx = initDoc('Users', `${users.length} total users`);
    sectionBadge(ctx, `All Users (${users.length})`);
    tbl(
        ctx,
        [['Name', 'Phone', 'Age', 'Gender', 'Onboarded', 'Quiz', 'Order Status', 'Blood Test', 'Journey', 'Joined']],
        users.map((u) => [
            u.name,
            u.phoneNumber,
            u.age != null ? String(u.age) : '—',
            u.gender ? cap(u.gender) : '—',
            u.hasCompletedOnboarding ? 'Yes' : 'No',
            u.hasCompletedQuiz ? 'Yes' : 'No',
            u.latestOrder ? `${cap(u.latestOrder.status)} ₹${u.latestOrder.amount.toLocaleString('en-IN')}` : '—',
            u.latestBloodReport ? cap(u.latestBloodReport.status) : '—',
            u.journeyStatusLabel || (u.journeyStatus ? cap(u.journeyStatus) : '—'),
            fmt(u.createdAt),
        ]),
        [24, 22, 8, 12, 16, 8, 22, 18, 22, 18],
    );
    const fileName = `users-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 4. Blood Tests ────────────────────────────────────────────────────────────

export interface BloodTestExport {
    id: string;
    userName: string;
    userPhone: string;
    reportType: string;
    status: string;
    paymentType: string | null;
    collectionAddress: string | null;
    requestedDate: string | null;
    requestedTime: string | null;
    appointmentDate: string | null;
    sampleCollectedAt: string | null;
    completedAt: string | null;
    createdAt: string;
}

export function exportBloodTestsPdf(reports: BloodTestExport[]): void {
    const ctx = initDoc('Blood Tests', `${reports.length} requests`);
    sectionBadge(ctx, `All Blood Tests (${reports.length})`);
    tbl(
        ctx,
        [['User', 'Phone', 'Type', 'Payment', 'Status', 'Appointment', 'Sample Collected', 'Completed', 'Requested']],
        reports.map((r) => [
            r.userName,
            r.userPhone,
            cap(r.reportType),
            r.paymentType ? cap(r.paymentType) : '—',
            cap(r.status),
            fmt(r.appointmentDate),
            fmt(r.sampleCollectedAt),
            fmt(r.completedAt),
            fmt(r.createdAt),
        ]),
        [24, 22, 16, 14, 20, 18, 22, 18, 18],
    );
    const fileName = `blood-tests-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 5. Consultations ──────────────────────────────────────────────────────────

export interface ConsultationExport {
    id: string;
    status: string;
    preferredDate: string | null;
    scheduledDate: string | null;
    notes: string | null;
    createdAt: string;
    user: { name: string; phoneNumber: string; whatsappNumber: string | null } | null;
}

export function exportConsultationsPdf(rows: ConsultationExport[]): void {
    const ctx = initDoc('Consultation Requests', `${rows.length} total`);
    sectionBadge(ctx, `All Consultations (${rows.length})`);
    tbl(
        ctx,
        [['User', 'Phone', 'WA Number', 'Status', 'Preferred Slot', 'Requested']],
        rows.map((r) => [
            r.user?.name || '—',
            r.user?.phoneNumber || '—',
            r.user?.whatsappNumber || '—',
            cap(r.status),
            fmtDt(r.preferredDate),
            fmtDt(r.createdAt),
        ]),
        [36, 26, 26, 18, 36, 36],
    );
    const fileName = `consultations-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 6. IPDs ───────────────────────────────────────────────────────────────────

export interface IPDExport {
    id: string;
    userName: string;
    userPhone: string;
    version: number;
    state: string;
    journeyStatus?: string;
    journeyStatusLabel?: string;
    reportType: string;
    adminApproved?: boolean;
    createdAt: string;
}

export function exportIPDsPdf(ipds: IPDExport[]): void {
    const ctx = initDoc('IPD Programs', `${ipds.length} total`);
    sectionBadge(ctx, `All IPDs (${ipds.length})`);
    tbl(
        ctx,
        [['User', 'Phone', 'Version', 'Status', 'Report Type', 'Admin Approved', 'Created']],
        ipds.map((r) => [
            r.userName,
            r.userPhone,
            String(r.version),
            r.journeyStatusLabel || (r.journeyStatus ? cap(r.journeyStatus) : cap(r.state)),
            cap(r.reportType),
            r.adminApproved ? 'Yes' : 'No',
            fmt(r.createdAt),
        ]),
        [32, 26, 16, 34, 22, 20, 22],
    );
    const fileName = `ipds-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 7. Promo Codes ────────────────────────────────────────────────────────────

export interface PromoCodeExport {
    id: string;
    code: string;
    type: 'PERCENT' | 'FIXED';
    value: number;
    isActive: boolean;
    createdAt: string;
}

export function exportPromoCodesPdf(codes: PromoCodeExport[]): void {
    const ctx = initDoc('Promo Codes', `${codes.length} total`);
    sectionBadge(ctx, `All Promo Codes (${codes.length})`);
    tbl(
        ctx,
        [['Code', 'Type', 'Value', 'Active', 'Created']],
        codes.map((c) => [
            c.code,
            cap(c.type),
            c.type === 'PERCENT' ? `${c.value}%` : `₹${c.value.toLocaleString('en-IN')}`,
            c.isActive ? 'Active' : 'Inactive',
            fmtDt(c.createdAt),
        ]),
        [50, 30, 30, 20, 48],
    );
    const fileName = `promo-codes-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 8. Doctors ────────────────────────────────────────────────────────────────

export interface DoctorExport {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    registrationNumber: string | null;
    isActive: boolean;
    createdAt: string;
}

export function exportDoctorsPdf(doctors: DoctorExport[]): void {
    const ctx = initDoc('Doctors', `${doctors.length} total`);
    sectionBadge(ctx, `All Doctors (${doctors.length})`);
    tbl(
        ctx,
        [['Name', 'Email', 'Phone', 'Reg. No.', 'Status', 'Created']],
        doctors.map((d) => [
            d.name,
            d.email,
            d.phone || '—',
            d.registrationNumber || '—',
            d.isActive ? 'Active' : 'Inactive',
            fmtDt(d.createdAt),
        ]),
        [30, 48, 24, 22, 16, 38],
    );
    const fileName = `doctors-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 9. Waitlist ───────────────────────────────────────────────────────────────

export interface WaitlistExport {
    id: string;
    name: string;
    gender: string;
    age: number;
    phoneNumber: string;
    email: string | null;
    createdAt: string;
}

export function exportWaitlistPdf(users: WaitlistExport[]): void {
    const ctx = initDoc('Waitlist', `${users.length} signups`);
    sectionBadge(ctx, `All Waitlist Users (${users.length})`);
    tbl(
        ctx,
        [['Name', 'Gender', 'Age', 'Phone', 'Email', 'Signed Up']],
        users.map((u) => [
            u.name,
            cap(u.gender || '—'),
            String(u.age),
            u.phoneNumber,
            u.email || '—',
            fmt(u.createdAt),
        ]),
        [36, 16, 10, 26, 48, 22],
    );
    const fileName = `waitlist-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 10. FAQs ──────────────────────────────────────────────────────────────────

export interface FAQExport {
    id: string;
    question: string;
    answer: string;
    order: number;
    isActive: boolean;
}

export function exportFAQsPdf(faqs: FAQExport[]): void {
    const ctx = initDoc('FAQs', `${faqs.length} questions`);
    const sorted = [...faqs].sort((a, b) => a.order - b.order);

    sectionBadge(ctx, `FAQ List (${faqs.length})`);
    tbl(
        ctx,
        [['#', 'Question', 'Answer', 'Active']],
        sorted.map((f, i) => [
            String(i + 1),
            f.question,
            f.answer,
            f.isActive ? 'Yes' : 'No',
        ]),
        [8, 60, 98, 12],
    );
    const fileName = `faqs-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 11. Chat Transcript ───────────────────────────────────────────────────────

export interface ChatMessageExport {
    id: string;
    direction: 'INBOUND' | 'OUTBOUND' | string;
    messageType: string;
    contentText: string | null;
    templateName?: string | null;
    mediaUrl?: string | null;
    status: string;
    createdAt: string;
}

export function exportChatPdf(name: string, phone: string, messages: ChatMessageExport[]): void {
    const ctx = initDoc(`Chat — ${name}`, `${phone} · ${messages.length} messages`);

    const { doc, L, R, CW, FOOT_Y, PW } = ctx;
    let y = ctx.y;

    sectionBadge(ctx, `Conversation with ${name} (${phone})`);
    y = ctx.y;

    if (messages.length === 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text('No messages in this conversation.', L, y);
        y += 8;
    } else {
        for (const msg of messages) {
            const outbound = msg.direction === 'OUTBOUND';
            const text = msg.contentText?.trim()
                || (msg.templateName ? `Template: ${msg.templateName}` : '')
                || (msg.mediaUrl ? '[Media]' : '')
                || `[${msg.messageType || 'message'}]`;

            const timestamp = new Date(msg.createdAt).toLocaleString('en-IN', {
                day: 'numeric', month: 'short',
                hour: '2-digit', minute: '2-digit',
            });

            const maxW = CW * 0.72;
            const lines = doc.splitTextToSize(text, maxW);
            const lineH = 4.5;
            const bubbleH = lines.length * lineH + 8;
            const metaH = 5;
            const totalH = bubbleH + metaH + 3;

            if (y + totalH > FOOT_Y - 12) { doc.addPage(); y = L; }

            const bubbleX = outbound ? PW - R - maxW : L;

            // Bubble background
            doc.setFillColor(outbound ? 20 : 248, outbound ? 184 : 250, outbound ? 166 : 252);
            doc.roundedRect(bubbleX, y, maxW, bubbleH, 2, 2, 'F');

            // Message text
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(outbound ? 255 : 30, outbound ? 255 : 41, outbound ? 255 : 59);
            doc.text(lines as string[], bubbleX + 4, y + 5.5);

            // Timestamp + direction
            const tY = y + bubbleH + 3;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(148, 163, 184);
            const metaText = `${outbound ? 'Sent' : 'Received'} · ${timestamp} · ${cap(msg.status)}`;
            doc.text(metaText, outbound ? PW - R : L, tY, { align: outbound ? 'right' : 'left' });

            y = tY + metaH;
        }
    }

    ctx.y = y;
    const safeName = name.replace(/[^a-z0-9]/gi, '-').toLowerCase();
    const fileName = `chat-${safeName}-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── 12. Keyword Rules ─────────────────────────────────────────────────────────

export interface KeywordRuleExport {
    id: string;
    key: string;
    category: 'ESCALATION' | 'FAQ';
    keywords: string[];
    excludeKeywords: string[] | null;
    replyText: string;
    isActive: boolean;
    noHumanFlag: boolean;
    quickReplyButtons: { title: string }[] | null;
}

export function exportKeywordRulesPdf(rules: KeywordRuleExport[]): void {
    const ctx = initDoc('Keyword Rules', `${rules.length} rules`);
    const faqs = rules.filter((r) => r.category === 'FAQ');
    const escalations = rules.filter((r) => r.category === 'ESCALATION');

    if (faqs.length > 0) {
        sectionBadge(ctx, `FAQ Rules (${faqs.length})`);
        tbl(
            ctx,
            [['Key', 'Keywords', 'Exclude', 'Reply', 'Buttons', 'Active']],
            faqs.map((r) => [
                r.key,
                r.keywords.join(', '),
                (r.excludeKeywords ?? []).join(', ') || '—',
                r.replyText.length > 80 ? r.replyText.slice(0, 77) + '…' : r.replyText,
                (r.quickReplyButtons ?? []).map((b) => b.title).join(', ') || '—',
                r.isActive ? 'Yes' : 'No',
            ]),
            [22, 32, 24, 60, 24, 12],
        );
    }

    if (escalations.length > 0) {
        sectionBadge(ctx, `Escalation Rules (${escalations.length})`);
        tbl(
            ctx,
            [['Key', 'Keywords', 'Exclude', 'Reply', 'No Human', 'Active']],
            escalations.map((r) => [
                r.key,
                r.keywords.join(', '),
                (r.excludeKeywords ?? []).join(', ') || '—',
                r.replyText.length > 80 ? r.replyText.slice(0, 77) + '…' : r.replyText,
                r.noHumanFlag ? 'Yes' : 'No',
                r.isActive ? 'Yes' : 'No',
            ]),
            [22, 32, 24, 66, 16, 12],
        );
    }

    const fileName = `keyword-rules-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}

// ── Questionnaire (IPD detail) ────────────────────────────────────────────────

export function exportQuestionnairePdf(
    rows: QuestionnaireExportRow[],
    meta: QuestionnaireExportMeta,
): void {
    const phone = meta.userPhone?.trim() || '—';
    const subtitle = `${meta.userName} · ${phone}${meta.progressLabel ? ` · ${meta.progressLabel}` : ''}`;
    const ctx = initDoc('Questionnaire', subtitle);

    if (meta.progressLabel) {
        sectionBadge(ctx, 'Progress');
        tbl(ctx, [['Page / status']], [[meta.progressLabel]], [ctx.CW]);
    }

    const primary = rows.filter((r) => r.source === 'Primary');
    const secondary = rows.filter((r) => r.source === 'Secondary');
    const other = rows.filter((r) => r.source !== 'Primary' && r.source !== 'Secondary');

    const renderBlock = (title: string, blockRows: QuestionnaireExportRow[]) => {
        if (blockRows.length === 0) return;
        sectionBadge(ctx, `${title} (${blockRows.length})`);
        tbl(
            ctx,
            [['Section', 'Question', 'Answer']],
            blockRows.map((r) => [r.section, r.question, r.answer || '—']),
            [36, 70, 72],
        );
    };

    if (rows.length === 0) {
        sectionBadge(ctx, 'Answers');
        tbl(ctx, [['Status']], [['No questionnaire data']], [ctx.CW]);
    } else {
        renderBlock('Primary questionnaire', primary);
        renderBlock('Secondary questionnaire', secondary);
        renderBlock('Other', other);
    }

    const safeName = meta.userName
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'user';
    const fileName = `questionnaire-${safeName}-${new Date().toISOString().slice(0, 10)}.pdf`;
    addFooters(ctx, fileName);
    ctx.doc.save(fileName);
}
