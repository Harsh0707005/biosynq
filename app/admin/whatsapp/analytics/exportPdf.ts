import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

// ── Shared types (imported by page.tsx) ───────────────────────────────────────

export interface Pipeline {
    totalConversations: number;
    introReplied: number;
    qStarted: number;
    qCompleted: number;
    qIncomplete: number;
    labBooked: number;
}

export interface Delivery {
    outbound: number;
    read: number;
    delivered: number;
    sent: number;
    failed: number;
    inbound: number;
}

export interface StateCount { state: string; count: number; }
export interface DropoffItem { cursor: number; count: number; }

export interface DroppedUser {
    id: string;
    waPhoneNumber: string;
    state: string;
    userName: string | null;
    hoursSilent: number;
    lastMessage: { status: string; direction: string; contentText: string | null } | null;
}

export interface TemplateUsage { templateName: string; count: number; }
export interface DailyMessage { date: string; inbound: number; outbound: number; }

export interface AnalyticsData {
    days: number;
    pipeline: Pipeline;
    delivery: Delivery;
    conversationsByState: StateCount[];
    dropoffByQuestion: DropoffItem[];
    droppedUsers: DroppedUser[];
    templateUsage: TemplateUsage[];
    dailyMessages: DailyMessage[];
}

export interface SegmentConversation {
    id: string;
    waPhoneNumber: string;
    userName: string | null;
    state: string;
    onboardingCursor: number;
    createdAt: string;
    lastInboundAt: string | null;
}

export type SegmentMap = Record<string, SegmentConversation[]>;

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(num: number, denom: number): string {
    if (denom === 0) return '—';
    return `${Math.round((num / denom) * 100)}%`;
}

function stateLabel(s: string): string {
    return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function fmtDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

function display(c: SegmentConversation): string {
    return c.userName ?? c.waPhoneNumber;
}

// ── Main ──────────────────────────────────────────────────────────────────────

export function exportAnalyticsPdf(
    data: AnalyticsData,
    days: number,
    segments: SegmentMap,
): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const PW = doc.internal.pageSize.getWidth();   // 210
    const PH = doc.internal.pageSize.getHeight();  // 297
    const L = 16;
    const R = 16;
    const CW = PW - L - R; // 178
    const FOOT_Y = PH - 10;

    const p = data.pipeline;
    const d = data.delivery;

    const now = new Date().toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' });
    const rangeStart = new Date(Date.now() - days * 86_400_000);
    const rangeEnd = new Date();
    const rangeLabel = `${rangeStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${rangeEnd.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;

    let y = L;

    // ── Layout helpers ──

    const ensureY = (need: number) => {
        if (y + need > FOOT_Y - 12) {
            doc.addPage();
            y = L;
        }
    };

    const sectionBadge = (title: string) => {
        ensureY(14);
        doc.setFillColor(20, 184, 166);
        doc.rect(L, y, CW, 8.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(255, 255, 255);
        doc.text(title, L + 4, y + 5.8);
        y += 12;
        doc.setTextColor(15, 23, 42);
    };

    const subHeading = (text: string) => {
        ensureY(9);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(text, L, y);
        y += 5.5;
        doc.setTextColor(15, 23, 42);
    };

    const smallNote = (text: string) => {
        ensureY(6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(text, L, y);
        y += 4.5;
    };

    // Wrapper around autoTable that tracks y and forces bottom margin so footer stays clear
    const tbl = (
        head: string[][],
        body: string[][],
        colWidths: number[],
    ) => {
        autoTable(doc, {
            startY: y,
            margin: { left: L, right: R, bottom: 18 },
            head,
            body,
            styles: {
                fontSize: 7.5,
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
                fontSize: 7.5,
            },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: Object.fromEntries(colWidths.map((w, i) => [i, { cellWidth: w }])),
            theme: 'grid',
        });
        y = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5;
    };

    const userTbl = (convs: SegmentConversation[], label: string) => {
        if (convs.length === 0) {
            smallNote(`${label}: no users in this segment.`);
            return;
        }
        subHeading(`${label} — ${convs.length} user${convs.length !== 1 ? 's' : ''}`);
        tbl(
            [['Name / Phone', 'WA Number', 'State', 'Joined', 'Last Active']],
            convs.map((c) => [
                display(c),
                c.userName ? c.waPhoneNumber : '—',
                stateLabel(c.state),
                fmtDate(c.createdAt),
                c.lastInboundAt ? fmtDate(c.lastInboundAt) : 'Never',
            ]),
            [46, 36, 46, 24, 26],
        );
    };

    // ────────────────────────────────────────────────────────────────────────────
    // COVER PAGE
    // ────────────────────────────────────────────────────────────────────────────

    // Header bar
    doc.setFillColor(13, 148, 136); // teal-600
    doc.rect(0, 0, PW, 38, 'F');
    // Accent stripe
    doc.setFillColor(20, 184, 166);
    doc.rect(0, 34, PW, 4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(255, 255, 255);
    doc.text('WhatsApp Analytics Report', L, 21);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(204, 251, 241);
    doc.text('Uveraa  ·  Admin Dashboard', L, 30);

    y = 50;

    // Meta box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(L, y, CW, 26, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Generated', L + 6, y + 9);
    doc.text('Period', L + 6, y + 18);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(now, L + 38, y + 9);
    doc.text(`Last ${days} days  (${rangeLabel})`, L + 38, y + 18);

    y += 32;

    // Summary stat boxes — 2 rows × 3 columns
    const statBoxes = [
        { label: 'Total Conversations', value: p.totalConversations.toLocaleString(), color: [20, 184, 166] as [number, number, number] },
        { label: 'Q Completed', value: p.qCompleted.toLocaleString(), color: [59, 130, 246] as [number, number, number] },
        { label: 'Lab Booked', value: p.labBooked.toLocaleString(), color: [16, 185, 129] as [number, number, number] },
        { label: 'Outbound Messages', value: d.outbound.toLocaleString(), color: [99, 102, 241] as [number, number, number] },
        { label: 'Read Rate', value: pct(d.read, d.outbound), color: [245, 158, 11] as [number, number, number] },
        { label: 'Failed Rate', value: pct(d.failed, d.outbound), color: [239, 68, 68] as [number, number, number] },
    ];

    const bW = (CW - 6) / 3;
    const bH = 22;
    statBoxes.forEach((s, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const bx = L + col * (bW + 3);
        const by = y + row * (bH + 3);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(bx, by, bW, bH, 2, 2, 'FD');
        // colour strip on left
        doc.setFillColor(...s.color);
        doc.roundedRect(bx, by, 3, bH, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.setTextColor(...s.color);
        doc.text(s.value, bx + 7, by + 12);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(s.label, bx + 7, by + 18.5);
    });
    y += 2 * (bH + 3) + 10;

    // Table of contents on cover
    const tocItems = [
        '1. Onboarding Pipeline  ·  funnel metrics + user lists per stage',
        '2. Message Delivery  ·  outbound / read / failed with user lists',
        '3. Questionnaire Drop-off  ·  drop count per question + user lists',
        '4. Conversation States  ·  active state distribution + user lists',
        '5. Inactive / Dropped Users  ·  silent users detail',
        '6. Top Templates Used  ·  usage counts + user lists per template',
        '7. Daily Message Volume  ·  day-by-day inbound and outbound',
    ];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Contents', L, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    tocItems.forEach((item) => {
        doc.text(`•  ${item}`, L + 3, y);
        y += 5;
    });

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 1 — ONBOARDING PIPELINE
    // ────────────────────────────────────────────────────────────────────────────

    doc.addPage();
    y = L;
    sectionBadge('1. Onboarding Pipeline');

    tbl(
        [['Stage', 'Users', 'Conversion', 'Notes']],
        [
            ['New Conversations', p.totalConversations.toLocaleString(), '— (baseline)', ''],
            ['Intro Replied', p.introReplied.toLocaleString(), pct(p.introReplied, p.totalConversations) + ' of total', ''],
            ['Questionnaire Started', p.qStarted.toLocaleString(), pct(p.qStarted, p.introReplied) + ' of replied', ''],
            ['Q Incomplete', p.qIncomplete.toLocaleString(), pct(p.qIncomplete, p.qStarted) + ' of started', 'Still in progress'],
            ['Q Completed', p.qCompleted.toLocaleString(), pct(p.qCompleted, p.qStarted) + ' of started', ''],
            ['Lab Booked', p.labBooked.toLocaleString(), pct(p.labBooked, p.qCompleted) + ' of completed', ''],
        ],
        [62, 26, 52, 38],
    );

    const funnelSegments: [string, string][] = [
        ['total', 'New Conversations'],
        ['intro_replied', 'Intro Replied'],
        ['q_started', 'Questionnaire Started'],
        ['q_incomplete', 'Questionnaire Incomplete'],
        ['q_completed', 'Questionnaire Completed'],
        ['lab_booked', 'Lab Booked'],
    ];
    for (const [key, label] of funnelSegments) {
        userTbl(segments[key] ?? [], label);
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 2 — MESSAGE DELIVERY
    // ────────────────────────────────────────────────────────────────────────────

    sectionBadge('2. Message Delivery');

    const deliveredNotRead = Math.max(0, d.delivered - d.read);

    tbl(
        [['Status', 'Count', '% of Outbound']],
        [
            ['Total Outbound Sent', d.outbound.toLocaleString(), '—'],
            ['Read by recipient', d.read.toLocaleString(), pct(d.read, d.outbound)],
            ['Delivered (not yet read)', deliveredNotRead.toLocaleString(), pct(deliveredNotRead, d.outbound)],
            ['Sent (awaiting delivery)', d.sent.toLocaleString(), pct(d.sent, d.outbound)],
            ['Failed', d.failed.toLocaleString(), pct(d.failed, d.outbound)],
            ['Inbound received', d.inbound.toLocaleString(), '—'],
        ],
        [88, 44, 46],
    );

    for (const [key, label] of [
        ['delivery:READ', 'Read — Users'],
        ['delivery:DELIVERED', 'Delivered — Users'],
        ['delivery:SENT', 'Sent (Pending) — Users'],
        ['delivery:FAILED', 'Failed — Users'],
    ] as [string, string][]) {
        userTbl(segments[key] ?? [], label);
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 3 — QUESTIONNAIRE DROP-OFF
    // ────────────────────────────────────────────────────────────────────────────

    sectionBadge('3. Questionnaire Drop-off');

    if (data.dropoffByQuestion.length === 0) {
        smallNote('No drop-off data for this period.');
    } else {
        const totalIncomplete = data.dropoffByQuestion.reduce((s, x) => s + x.count, 0);
        const avgCursor = (
            data.dropoffByQuestion.reduce((s, x) => s + x.cursor * x.count, 0) /
            Math.max(1, totalIncomplete)
        ).toFixed(1);

        tbl(
            [['Question #', 'Users Dropped', '% of Total Incomplete']],
            [
                ...data.dropoffByQuestion.map((item) => [
                    `Question ${item.cursor}`,
                    item.count.toLocaleString(),
                    pct(item.count, totalIncomplete),
                ]),
                ['Total incomplete', totalIncomplete.toLocaleString(), '100%'],
                ['Avg. question reached', avgCursor, ''],
            ],
            [68, 50, 60],
        );

        for (const item of data.dropoffByQuestion) {
            userTbl(
                segments[`dropoff:${item.cursor}`] ?? [],
                `Dropped at Question ${item.cursor}`,
            );
        }
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 4 — CONVERSATION STATES
    // ────────────────────────────────────────────────────────────────────────────

    sectionBadge('4. Conversation States');

    const sortedStates = [...data.conversationsByState].sort((a, b) => b.count - a.count);

    if (sortedStates.length === 0) {
        smallNote('No state data for this period.');
    } else {
        tbl(
            [['State', 'Count', '% of Total Conversations']],
            sortedStates.map((s) => [
                stateLabel(s.state),
                s.count.toLocaleString(),
                pct(s.count, p.totalConversations),
            ]),
            [88, 44, 46],
        );

        for (const s of sortedStates) {
            userTbl(segments[`state:${s.state}`] ?? [], stateLabel(s.state));
        }
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 5 — INACTIVE / DROPPED USERS
    // ────────────────────────────────────────────────────────────────────────────

    sectionBadge('5. Inactive / Dropped Users');

    if (data.droppedUsers.length === 0) {
        smallNote('No dropped users in this period.');
    } else {
        tbl(
            [['Name / Phone', 'WA Number', 'State', 'Hours Silent', 'Last Msg']],
            data.droppedUsers.map((u) => [
                u.userName ?? u.waPhoneNumber,
                u.userName ? u.waPhoneNumber : '—',
                stateLabel(u.state),
                `${u.hoursSilent}h`,
                u.lastMessage
                    ? `${u.lastMessage.direction === 'INBOUND' ? '↙' : '↗'} ${u.lastMessage.status.toLowerCase()}`
                    : 'None',
            ]),
            [46, 38, 46, 22, 26],
        );
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 6 — TOP TEMPLATES USED
    // ────────────────────────────────────────────────────────────────────────────

    sectionBadge('6. Top Templates Used');

    if (data.templateUsage.length === 0) {
        smallNote('No template messages sent in this period.');
    } else {
        tbl(
            [['Template Name', 'Times Used']],
            data.templateUsage.map((t) => [t.templateName, t.count.toLocaleString()]),
            [130, 48],
        );

        for (const t of data.templateUsage) {
            userTbl(segments[`template:${t.templateName}`] ?? [], `Template: ${t.templateName}`);
        }
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SECTION 7 — DAILY MESSAGE VOLUME
    // ────────────────────────────────────────────────────────────────────────────

    sectionBadge('7. Daily Message Volume');

    if (data.dailyMessages.length === 0) {
        smallNote('No daily message data for this period.');
    } else {
        const totalIn = data.dailyMessages.reduce((s, x) => s + x.inbound, 0);
        const totalOut = data.dailyMessages.reduce((s, x) => s + x.outbound, 0);

        tbl(
            [['Date', 'Inbound', 'Outbound', 'Total']],
            [
                ...data.dailyMessages.map((dm) => [
                    new Date(dm.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
                    dm.inbound.toLocaleString(),
                    dm.outbound.toLocaleString(),
                    (dm.inbound + dm.outbound).toLocaleString(),
                ]),
                ['TOTAL', totalIn.toLocaleString(), totalOut.toLocaleString(), (totalIn + totalOut).toLocaleString()],
            ],
            [68, 36, 38, 36],
        );
    }

    // ────────────────────────────────────────────────────────────────────────────
    // FOOTERS — added to every page after all content is drawn
    // ────────────────────────────────────────────────────────────────────────────

    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(L, FOOT_Y - 3, PW - R, FOOT_Y - 3);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text(`WhatsApp Analytics  ·  Last ${days} days  ·  ${now}`, L, FOOT_Y);
        doc.text(`Page ${i} of ${totalPages}`, PW - R, FOOT_Y, { align: 'right' });
    }

    // ────────────────────────────────────────────────────────────────────────────
    // SAVE
    // ────────────────────────────────────────────────────────────────────────────

    const filename = `whatsapp-analytics-${days}d-${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
}
