/**
 * Everything the agent can do, declared in one place.
 *
 * A tool is a thin description of an admin operation: what it is called, what it takes, how
 * risky it is, how to show it to an admin before it runs, and which admin endpoint carries it
 * out. Adding a capability means adding an entry here — there is no second place to update, and
 * nothing to teach the model separately, because the system prompt is generated from this list.
 *
 * Risk is the part worth reading carefully. `read` runs unattended. `write` stops and waits for
 * an approval. `destructive` stops, waits, and makes the admin retype a phrase. The model does
 * not get to choose; the risk is fixed per tool and the loop enforces it, so a persuasively
 * worded request cannot talk its way into a delete.
 */

import { prisma } from '@/lib/prisma/db';
import type { ActionPreview, AgentTool } from './types';
import { findOrder, findPerson, orderDetail, personOverview, planSummary } from './lookups';

// ── Preview helpers ──────────────────────────────────────────────────────────
// Each reads the live row, so the admin confirms against what is actually there rather than
// against the model's description of it. A missing target is surfaced here, before the call.

const missing = (what: string, id: string): ActionPreview => ({
    title: `${what} ${id} was not found`,
    warnings: ['Nothing matches this id — the action would fail. Check the id first.'],
});

async function planPreview(
    ipdId: string,
    verb: string,
    warnings: string[] = [],
): Promise<ActionPreview> {
    const ipd = await prisma.iPD.findUnique({
        where: { id: ipdId },
        select: {
            version: true,
            state: true,
            cycleNumber: true,
            user: { select: { name: true, phoneNumber: true } },
        },
    });
    if (!ipd) return missing('Plan', ipdId);
    return {
        title: `${verb} — ${ipd.user.name}`,
        detail: `Plan v${ipd.version} · month ${ipd.cycleNumber} · state ${ipd.state} · ${ipd.user.phoneNumber}`,
        warnings,
    };
}

async function orderPreview(
    orderId: string,
    verb: string,
    warnings: string[] = [],
): Promise<ActionPreview> {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: {
            uvOrderId: true,
            status: true,
            amount: true,
            trackingNumber: true,
            nimbuspostShipment: true,
            rapidshypShipment: true,
            shiprocketShipment: true,
            user: { select: { name: true, phoneNumber: true } },
        },
    });
    if (!order) return missing('Order', orderId);
    const booked = [
        order.nimbuspostShipment ? 'NimbusPost' : null,
        order.rapidshypShipment ? 'RapidShyp' : null,
        order.shiprocketShipment ? 'Shiprocket' : null,
    ].filter(Boolean);
    return {
        title: `${verb} — ${order.uvOrderId ?? orderId}`,
        detail: [
            `${order.user.name} · ${order.user.phoneNumber}`,
            `status ${order.status} · ₹${order.amount}`,
            order.trackingNumber ? `AWB ${order.trackingNumber}` : null,
            booked.length ? `booked with ${booked.join(', ')}` : null,
        ]
            .filter(Boolean)
            .join(' · '),
        warnings,
    };
}

// ── Schema shorthands ────────────────────────────────────────────────────────

const str = (description: string) => ({ type: 'string', description });
const bool = (description: string) => ({ type: 'boolean', description });
const num = (description: string) => ({ type: 'number', description });
const enumOf = (values: string[], description: string) => ({
    type: 'string',
    enum: values,
    description,
});

const PAGE_PROPS = {
    page: { type: 'integer', description: 'Page number, 1-based. Default 1.' },
    limit: { type: 'integer', description: 'Rows per page. Default 10, keep it small.' },
};

const ORDER_STATUSES = [
    'pending',
    'failed',
    'NEW',
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    'SHIPPED',
    'DELIVERED',
];

// ── The tools ────────────────────────────────────────────────────────────────

export const TOOLS: AgentTool[] = [
    // ─────────────────────────────── People: reads ───────────────────────────
    {
        name: 'find_person',
        group: 'Customers',
        risk: 'read',
        description:
            'Resolve a customer from a name, phone number, email, patient id or user id into candidate user ids. Always start here when the admin names someone rather than giving an id, and if more than one person comes back, ask which one instead of guessing.',
        schema: {
            type: 'object',
            properties: { query: str('Name, phone, email, UV patient id or user id.') },
            required: ['query'],
        },
        label: (i) => `Find "${i.query}"`,
        run: (i) => findPerson(String(i.query)),
    },
    {
        name: 'get_person',
        group: 'Customers',
        risk: 'read',
        description:
            'The whole picture for one customer: profile, pipeline stage, questionnaire progress, every plan with its review state, orders with courier and tracking, blood reports, consultations and renewal phase. This is the right tool for "tell me about X" and for finding the ids other tools need.',
        schema: {
            type: 'object',
            properties: { userId: str('The user id, from find_person.') },
            required: ['userId'],
        },
        label: () => 'Open customer record',
        run: (i) => personOverview(String(i.userId)),
    },
    {
        name: 'list_people',
        group: 'Customers',
        risk: 'read',
        description:
            'The Users table, with the same filters the page has. Use it for cohort questions — who is stuck, who is in a stage, who has no orders — not for looking up one person.',
        schema: {
            type: 'object',
            properties: {
                ...PAGE_PROPS,
                search: str('Name, phone or email fragment.'),
                stage: str(
                    'Pipeline stage key, e.g. LEADS, ONBOARDED, IPD_AWAITING_ADMIN, PENDING_DOCTOR_APPROVAL, READY_FOR_USER_RELEASE, RELEASED_TO_USER, OPS_IN_PROGRESS, KIT_DISPATCHED, MONTH_1_ACTIVE, MONTH_2_RENEWAL_PENDING, MONTH_2_RECALIBRATION_IN_PROGRESS, MONTH_2_ACTIVE.',
                ),
                journeyStatus: str('Journey status key, if you want that rather than stage.'),
                bloodStatus: str('Blood report status filter.'),
                orderStatus: str('Order status filter.'),
                onboarded: enumOf(['yes', 'no', 'all'], 'Completed onboarding.'),
                quiz: enumOf(['yes', 'no', 'all'], 'Completed the questionnaire.'),
                hasOrders: enumOf(['yes', 'no', 'all'], 'Has placed any order.'),
                stuck: enumOf(['yes', 'no', 'all'], 'Stalled part-way through the questionnaire.'),
                gender: str('Gender filter.'),
                ageMin: num('Minimum age.'),
                ageMax: num('Maximum age.'),
                startDate: str('Joined on or after, YYYY-MM-DD.'),
                endDate: str('Joined on or before, YYYY-MM-DD.'),
                sort: str('Sort key, e.g. created, name, stage.'),
                dir: enumOf(['asc', 'desc'], 'Sort direction.'),
            },
        },
        label: (i) => (i.stage ? `List users in ${i.stage}` : 'List users'),
        run: (i, ctx) => ctx.api('GET', '/api/admin/users', { query: { limit: 10, ...i } }),
    },

    // ─────────────────────────────── Plans: reads ────────────────────────────
    {
        name: 'get_plan',
        group: 'Plans',
        risk: 'read',
        description:
            'One plan (IPD): its state in the review chain, whether it went to the doctors, who approved it and when, the supplement stack as names and dosages, pricing total, and the last dozen changes. Use it before moving a plan, so you know which step it is actually on.',
        schema: {
            type: 'object',
            properties: { ipdId: str('The plan (IPD) id.') },
            required: ['ipdId'],
        },
        label: () => 'Open plan',
        run: (i) => planSummary(String(i.ipdId)),
    },
    {
        name: 'list_plans',
        group: 'Plans',
        risk: 'read',
        description:
            'The IPDs table, with the page filters. Good for "what is waiting on me", "what is sitting with the doctors", "which month-2 plans are unpaid".',
        schema: {
            type: 'object',
            properties: {
                ...PAGE_PROPS,
                search: str('Customer name or phone fragment.'),
                state: str('IPD state, e.g. STACK_GENERATED, DOCTOR_APPROVED, ADMIN_APPROVED.'),
                stage: str('Pipeline stage key, same vocabulary as list_people.'),
                tab: str('Board tab: all, review, doctor, release, month1, month2.'),
                cycle: str('Month/cycle number, e.g. 1 or 2.'),
                paid: enumOf(['yes', 'no', 'all'], 'Kit paid for.'),
                doctor: enumOf(['released', 'pending', 'all'], 'Released to the doctor panel.'),
                bloodWork: str('Blood work present: yes, no or all.'),
                bloodSource: enumOf(['uploaded', 'scheduled', 'none', 'all'], 'Where labs came from.'),
                founders: enumOf(['yes', 'no', 'all'], 'Founders Benefit applied.'),
                reportType: str('preliminary or final.'),
                unread: enumOf(['unread', 'read', 'all'], 'Unopened by any admin.'),
                startDate: str('Created on or after, YYYY-MM-DD.'),
                endDate: str('Created on or before, YYYY-MM-DD.'),
                sort: str('Sort key.'),
                dir: enumOf(['asc', 'desc'], 'Sort direction.'),
            },
        },
        label: (i) => (i.tab ? `List plans (${i.tab})` : 'List plans'),
        run: (i, ctx) => ctx.api('GET', '/api/admin/ipds', { query: { limit: 10, ...i } }),
    },

    // ─────────────────────────────── Plans: writes ───────────────────────────
    {
        name: 'plan_send_to_doctors',
        group: 'Plans',
        risk: 'write',
        description:
            'Step 1 of review: release a generated plan to the doctor panel. Requires state STACK_GENERATED or ESCALATION_PENDING. Messages every active doctor on WhatsApp.',
        schema: {
            type: 'object',
            properties: { ipdId: str('The plan id.') },
            required: ['ipdId'],
        },
        label: () => 'Send plan to doctors',
        preview: (i) =>
            planPreview(String(i.ipdId), 'Release plan to the doctor panel', [
                'Sends a new-case WhatsApp message to every active doctor.',
            ]),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/approve`, { body: { action: 'approve' } }),
    },
    {
        name: 'plan_send_back_to_doctor',
        group: 'Plans',
        risk: 'write',
        description:
            'Send an already-approved plan back for a fresh doctor review without regenerating it. Requires state DOCTOR_APPROVED or ADMIN_APPROVED.',
        schema: {
            type: 'object',
            properties: { ipdId: str('The plan id.') },
            required: ['ipdId'],
        },
        label: () => 'Send plan back to doctor review',
        preview: (i) =>
            planPreview(String(i.ipdId), 'Send plan back to doctor review', [
                'Clears the existing doctor approval and re-notifies the doctors.',
            ]),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/approve`, {
                body: { action: 'resubmit_to_doctor' },
            }),
    },
    {
        name: 'plan_record_doctor_approval',
        group: 'Plans',
        risk: 'write',
        description:
            "Record a doctor's sign-off that arrived outside the doctor panel — on WhatsApp or over the phone. The record says an admin entered it on the doctor's written confirmation; it does not pose as the doctor. Needs the doctor's name and a description of the confirmation of at least ten characters. Only for a plan already released to the doctor panel.",
        schema: {
            type: 'object',
            properties: {
                ipdId: str('The plan id.'),
                doctorName: str('The doctor who approved it.'),
                confirmation: str(
                    'How the approval arrived, e.g. "approved on WhatsApp on 14 Oct, incl. the allergy flag".',
                ),
            },
            required: ['ipdId', 'doctorName', 'confirmation'],
        },
        label: (i) => `Record ${i.doctorName}'s approval`,
        preview: (i) =>
            planPreview(String(i.ipdId), `Record ${i.doctorName}'s offline approval`, [
                'Marks the plan DOCTOR_APPROVED on a confirmation given outside the panel.',
                `Stored note: "${String(i.confirmation).slice(0, 160)}"`,
            ]),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/approve`, {
                body: {
                    action: 'record_doctor_approval',
                    doctorName: i.doctorName,
                    confirmation: i.confirmation,
                },
            }),
    },
    {
        name: 'plan_release_to_user',
        group: 'Plans',
        risk: 'write',
        description:
            'Step 2 of review: release a doctor-approved plan to the customer, which opens their kit purchase. Requires state DOCTOR_APPROVED. Generates their report, emails them and asks them on WhatsApp to confirm the kit.',
        schema: {
            type: 'object',
            properties: {
                ipdId: str('The plan id.'),
                foundersDiscount: bool('Apply the Founders Benefit (₹1,000 off). Default false.'),
            },
            required: ['ipdId'],
        },
        label: () => 'Release plan to customer',
        preview: (i) =>
            planPreview(String(i.ipdId), 'Release plan to the customer', [
                'Emails the customer that their plan is ready and asks them on WhatsApp to confirm the kit.',
                'Generates and stores their user-facing report.',
                i.foundersDiscount === true
                    ? 'Founders Benefit applied — ₹1,000 off their kit.'
                    : 'No Founders Benefit applied.',
            ]),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/approve`, {
                body: {
                    action: 'release_to_user',
                    foundersDiscount: i.foundersDiscount === true,
                },
            }),
    },
    {
        name: 'plan_revoke_doctor_access',
        group: 'Plans',
        risk: 'write',
        description:
            'Pull a plan back from the doctor panel, so it waits on admin review again. Use when a plan went out too early.',
        schema: {
            type: 'object',
            properties: { ipdId: str('The plan id.') },
            required: ['ipdId'],
        },
        label: () => 'Revoke doctor access',
        preview: (i) =>
            planPreview(String(i.ipdId), 'Revoke the doctor panel’s access to this plan', [
                'Doctors lose sight of the case until it is released again.',
            ]),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/approve`, { body: { action: 'revoke' } }),
    },
    {
        name: 'plan_mark_paid',
        group: 'Plans',
        risk: 'write',
        description:
            'Record an offline payment for a released plan: creates a NEW kit order the way a verified Razorpay payment would, allocates the patient id and snapshots the paid stack. Only for a released plan, and only up to month 2.',
        schema: {
            type: 'object',
            properties: {
                ipdId: str('The plan id.'),
                amount: num('Rupees actually collected. Omit to use their personalised kit price.'),
                note: str('Why it was marked paid, e.g. "UPI to company account, ref 4471".'),
            },
            required: ['ipdId'],
        },
        label: () => 'Record offline payment',
        preview: (i) =>
            planPreview(
                String(i.ipdId),
                'Record an offline payment and create the kit order',
                [
                    i.amount != null
                        ? `Amount: ₹${i.amount} (admin override).`
                        : 'Amount: their personalised kit price, less any Founders Benefit.',
                    'Creates a real paid order — it will show in ops and the customer will be emailed.',
                    'Money is not taken; this only records that it was already received.',
                ],
            ),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/mark-paid`, {
                body: {
                    ...(i.amount != null ? { amount: i.amount } : {}),
                    ...(i.note ? { note: i.note } : {}),
                },
            }),
    },
    {
        name: 'plan_regenerate',
        group: 'Plans',
        risk: 'write',
        description:
            'Queue a fresh generation of the plan from the questionnaire and labs. Takes several minutes, costs model credits, and produces a new version that has to go through review again.',
        schema: {
            type: 'object',
            properties: {
                ipdId: str('The plan id.'),
                provider: enumOf(['claude', 'openai'], 'Which model to generate with.'),
            },
            required: ['ipdId'],
        },
        label: () => 'Regenerate plan',
        preview: (i) =>
            planPreview(String(i.ipdId), 'Regenerate this plan', [
                'Runs for several minutes and spends model credits.',
                'The new version starts review from the beginning.',
            ]),
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/ipd/${i.ipdId}/regenerate`, {
                body: { ...(i.provider ? { provider: i.provider } : {}) },
            }),
    },
    {
        name: 'plan_cancel_generation',
        group: 'Plans',
        risk: 'write',
        description: 'Cancel a plan generation that is still running or queued.',
        schema: {
            type: 'object',
            properties: { ipdId: str('The plan id.') },
            required: ['ipdId'],
        },
        label: () => 'Cancel plan generation',
        preview: (i) => planPreview(String(i.ipdId), 'Cancel the running plan generation'),
        run: (i, ctx) => ctx.api('DELETE', `/api/admin/ipd/${i.ipdId}/regenerate`),
    },

    // ─────────────────────────────── Fulfilment ──────────────────────────────
    {
        name: 'find_order',
        group: 'Fulfilment',
        risk: 'read',
        description:
            'Find orders by UV order number, AWB/tracking number, customer name or phone. Returns order ids for the other fulfilment tools.',
        schema: {
            type: 'object',
            properties: { query: str('UV order number, AWB, customer name or phone.') },
            required: ['query'],
        },
        label: (i) => `Find order "${i.query}"`,
        run: (i) => findOrder(String(i.query)),
    },
    {
        name: 'get_order',
        group: 'Fulfilment',
        risk: 'read',
        description:
            'One order in full: payment, delivery address, ops notes and QC, every courier booking with AWB and tracking, booking errors, and the dispatch timeline.',
        schema: {
            type: 'object',
            properties: { orderId: str('The order id, from find_order.') },
            required: ['orderId'],
        },
        label: () => 'Open order',
        run: (i) => orderDetail(String(i.orderId)),
    },
    {
        name: 'list_orders',
        group: 'Fulfilment',
        risk: 'read',
        description: 'The Ops board. Filter by status to see what is waiting at each stage.',
        schema: {
            type: 'object',
            properties: {
                ...PAGE_PROPS,
                status: str(
                    `Order status, or several comma-separated. One of: ${ORDER_STATUSES.join(', ')}.`,
                ),
                q: str('Customer name, phone or order number fragment.'),
            },
        },
        label: (i) => (i.status ? `List ${i.status} orders` : 'List orders'),
        run: (i, ctx) => ctx.api('GET', '/api/admin/ops/orders', { query: { limit: 10, ...i } }),
    },
    {
        name: 'order_update',
        group: 'Fulfilment',
        risk: 'write',
        description:
            'Move an order through the ops lifecycle, or correct its tracking number, notes or delivery address. A forward status change emails the customer, and SHIPPED or DELIVERED also messages them on WhatsApp. Illegal transitions are refused unless `force` is set.',
        schema: {
            type: 'object',
            properties: {
                orderId: str('The order id.'),
                status: enumOf(ORDER_STATUSES, 'New status.'),
                trackingNumber: str('Courier AWB.'),
                opsNotes: str('Free-text ops note, replaces what is there.'),
                shippingAddress: str('House/flat, street, area.'),
                shippingCity: str('City.'),
                shippingState: str('State.'),
                shippingPincode: str('6-digit pincode.'),
                force: bool('Allow a transition the lifecycle does not normally permit.'),
            },
            required: ['orderId'],
        },
        label: (i) => (i.status ? `Set order to ${i.status}` : 'Update order'),
        preview: (i) => {
            const warnings: string[] = [];
            if (i.status) {
                warnings.push(
                    `Status → ${i.status}. A forward move emails the customer; SHIPPED and DELIVERED also WhatsApp them.`,
                );
            }
            if (i.force === true) {
                warnings.push('Forced — the normal lifecycle check is being skipped.');
            }
            if (i.shippingAddress || i.shippingCity || i.shippingState || i.shippingPincode) {
                warnings.push('Changes the delivery address. Re-book the courier if it is already booked.');
            }
            return orderPreview(String(i.orderId), 'Update order', warnings);
        },
        run: (i, ctx) => {
            const { orderId, ...rest } = i;
            return ctx.api('PATCH', `/api/admin/ops/orders/${orderId}`, { body: rest });
        },
    },
    {
        name: 'order_book_courier',
        group: 'Fulfilment',
        risk: 'write',
        description:
            'Book the shipment with NimbusPost and get an AWB. Needs the real package weight in kg and its dimensions in cm. This is a live booking with the courier.',
        schema: {
            type: 'object',
            properties: {
                orderId: str('The order id.'),
                packageWeight: num('Weight in kg, greater than 0.'),
                packageLength: num('Length in cm.'),
                packageBreadth: num('Breadth in cm.'),
                packageHeight: num('Height in cm.'),
                courierId: num('Specific NimbusPost courier id. Omit to let them pick.'),
            },
            required: ['orderId', 'packageWeight', 'packageLength', 'packageBreadth', 'packageHeight'],
        },
        label: () => 'Book courier (NimbusPost)',
        preview: (i) =>
            orderPreview(String(i.orderId), 'Book the shipment with NimbusPost', [
                `Package: ${i.packageWeight} kg, ${i.packageLength} × ${i.packageBreadth} × ${i.packageHeight} cm.`,
                'A real booking with the courier — cancelling it afterwards has to be done with them.',
            ]),
        run: (i, ctx) => {
            const { orderId, ...rest } = i;
            return ctx.api('POST', `/api/admin/ops/orders/${orderId}/nimbuspost`, { body: rest });
        },
    },
    {
        name: 'order_delete',
        group: 'Fulfilment',
        risk: 'destructive',
        description:
            'Delete an order permanently, with its courier booking logs. Both the order id and its UV order number are required and must belong to the same order. There is no undo and no audit table — only a server log line.',
        schema: {
            type: 'object',
            properties: {
                orderId: str('The order id.'),
                uvOrderId: str('The UV order number of that same order, e.g. UV-ORD1113-0257.'),
                force: bool('Delete even though a courier booking is live, abandoning it.'),
            },
            required: ['orderId', 'uvOrderId'],
        },
        label: (i) => `Delete order ${i.uvOrderId}`,
        preview: async (i) => {
            const preview = await orderPreview(String(i.orderId), 'Delete order', [
                'Permanent. The order, its courier booking logs and its ops history go.',
                'Webhook events and email logs stay, with their order link cleared.',
            ]);
            return { ...preview, phrase: `delete ${i.uvOrderId}` };
        },
        run: (i, ctx) =>
            ctx.api('DELETE', `/api/admin/ops/orders/${i.orderId}`, {
                body: { confirm: i.uvOrderId, ...(i.force === true ? { force: true } : {}) },
            }),
    },

    // ─────────────────────────────── Lab work ────────────────────────────────
    {
        name: 'list_lab_bookings',
        group: 'Lab work',
        risk: 'read',
        description: 'The Blood Tests board: uploads and home-collection bookings with their status.',
        schema: {
            type: 'object',
            properties: {
                ...PAGE_PROPS,
                status: str('Report status: pending, scheduled, sample_collected, processing, completed, analyzed, cancelled.'),
                search: str('Customer name or phone fragment.'),
            },
        },
        label: () => 'List blood tests',
        run: (i, ctx) => ctx.api('GET', '/api/admin/blood-tests', { query: { limit: 10, ...i } }),
    },
    {
        name: 'lab_booking_update',
        group: 'Lab work',
        risk: 'write',
        description:
            "Move a blood test's status along, or set its appointment date.",
        schema: {
            type: 'object',
            properties: {
                reportId: str('The blood report id.'),
                status: enumOf(
                    [
                        'pending',
                        'scheduled',
                        'sample_collected',
                        'processing',
                        'completed',
                        'analyzed',
                        'cancelled',
                    ],
                    'New status.',
                ),
                appointmentDate: str('Appointment date-time, ISO 8601.'),
            },
            required: ['reportId'],
        },
        label: (i) => (i.status ? `Set blood test to ${i.status}` : 'Update blood test'),
        preview: async (i) => {
            const report = await prisma.bloodReport.findUnique({
                where: { id: String(i.reportId) },
                select: {
                    status: true,
                    reportType: true,
                    user: { select: { name: true, phoneNumber: true } },
                },
            });
            if (!report) return missing('Blood report', String(i.reportId));
            return {
                title: `Update blood test — ${report.user.name}`,
                detail: `${report.reportType} · currently ${report.status} · ${report.user.phoneNumber}`,
                warnings: [
                    ...(i.status ? [`Status → ${i.status}.`] : []),
                    ...(i.appointmentDate ? [`Appointment → ${i.appointmentDate}.`] : []),
                ],
            };
        },
        run: (i, ctx) => ctx.api('PATCH', '/api/admin/blood-tests', { body: i }),
    },

    // ─────────────────────────────── Consultations ───────────────────────────
    {
        name: 'list_consultations',
        group: 'Consultations',
        risk: 'read',
        description: 'Consultation requests, newest first, with who asked and when.',
        schema: { type: 'object', properties: { ...PAGE_PROPS } },
        label: () => 'List consultations',
        run: (i, ctx) => ctx.api('GET', '/api/admin/consultations', { query: i }),
    },
    {
        name: 'consultation_set_status',
        group: 'Consultations',
        risk: 'write',
        description: 'Mark a consultation request done, or put it back to pending.',
        schema: {
            type: 'object',
            properties: {
                consultationId: str('The consultation id.'),
                status: enumOf(['pending', 'done'], 'New status.'),
            },
            required: ['consultationId', 'status'],
        },
        label: (i) => `Mark consultation ${i.status}`,
        preview: async (i) => {
            const row = await prisma.consultation.findUnique({
                where: { id: String(i.consultationId) },
                select: {
                    status: true,
                    createdAt: true,
                    user: { select: { name: true, phoneNumber: true } },
                },
            });
            if (!row) return missing('Consultation', String(i.consultationId));
            return {
                title: `Mark consultation ${i.status} — ${row.user.name}`,
                detail: `currently ${row.status} · requested ${row.createdAt.toISOString().slice(0, 10)} · ${row.user.phoneNumber}`,
            };
        },
        run: (i, ctx) =>
            ctx.api('PATCH', `/api/admin/consultations/${i.consultationId}`, {
                body: { status: i.status },
            }),
    },

    // ─────────────────────────────── Messaging ───────────────────────────────
    {
        name: 'list_whatsapp_chats',
        group: 'WhatsApp',
        risk: 'read',
        description: 'WhatsApp conversations with their last message, for finding a conversation id.',
        schema: {
            type: 'object',
            properties: { search: str('Name or phone fragment.') },
        },
        label: () => 'List WhatsApp chats',
        run: (i, ctx) => ctx.api('GET', '/api/admin/whatsapp/chats', { query: i }),
    },
    {
        name: 'read_whatsapp_chat',
        group: 'WhatsApp',
        risk: 'read',
        description: 'The messages in one WhatsApp conversation, so you can read what was said before replying.',
        schema: {
            type: 'object',
            properties: { conversationId: str('The conversation id.') },
            required: ['conversationId'],
        },
        label: () => 'Read WhatsApp chat',
        run: (i, ctx) =>
            ctx.api('GET', `/api/admin/whatsapp/chats/${i.conversationId}/messages`),
    },
    {
        name: 'whatsapp_send',
        group: 'WhatsApp',
        risk: 'write',
        description:
            'Send a WhatsApp message to a customer in an existing conversation. It reaches a real person immediately. Quote the exact text you intend to send and let the admin read it before it goes.',
        schema: {
            type: 'object',
            properties: {
                conversationId: str('The conversation id, from list_whatsapp_chats or get_person.'),
                message: str('The message text, max 1024 characters.'),
            },
            required: ['conversationId', 'message'],
        },
        label: () => 'Send WhatsApp message',
        preview: async (i) => {
            const convo = await prisma.whatsAppConversation.findUnique({
                where: { id: String(i.conversationId) },
                select: { waPhoneNumber: true, user: { select: { name: true } } },
            });
            if (!convo) return missing('Conversation', String(i.conversationId));
            return {
                title: `WhatsApp ${convo.user?.name ?? convo.waPhoneNumber}`,
                detail: String(i.message),
                warnings: ['Goes to a real customer as soon as this is approved.'],
            };
        },
        run: (i, ctx) =>
            ctx.api('POST', `/api/admin/whatsapp/chats/${i.conversationId}/send`, {
                body: { message: i.message },
            }),
    },
    {
        name: 'whatsapp_start_chat',
        group: 'WhatsApp',
        risk: 'write',
        description:
            'Open a WhatsApp conversation with a phone number that does not have one yet. Returns the conversation id to send into.',
        schema: {
            type: 'object',
            properties: {
                phone: str('Phone number, with or without +91.'),
                name: str('Name to label the conversation with.'),
            },
            required: ['phone'],
        },
        label: (i) => `Start WhatsApp chat with ${i.phone}`,
        preview: async (i) => ({
            title: `Open a WhatsApp conversation with ${i.phone}`,
            detail: i.name ? `Labelled "${i.name}"` : undefined,
        }),
        run: (i, ctx) => ctx.api('POST', '/api/admin/whatsapp/chats/start', { body: i }),
    },
    {
        name: 'whatsapp_clear_chat',
        group: 'WhatsApp',
        risk: 'destructive',
        description:
            'Delete every message in a WhatsApp conversation from our records. The customer keeps their copy; we lose ours, including the history behind any dispute.',
        schema: {
            type: 'object',
            properties: { conversationId: str('The conversation id.') },
            required: ['conversationId'],
        },
        label: () => 'Clear WhatsApp history',
        preview: async (i) => {
            const convo = await prisma.whatsAppConversation.findUnique({
                where: { id: String(i.conversationId) },
                select: {
                    waPhoneNumber: true,
                    user: { select: { name: true } },
                    _count: { select: { messages: true } },
                },
            });
            if (!convo) return missing('Conversation', String(i.conversationId));
            const who = convo.user?.name ?? convo.waPhoneNumber;
            return {
                title: `Delete ${convo._count.messages} messages — ${who}`,
                detail: convo.waPhoneNumber,
                warnings: ['Permanent. Our side of the conversation is gone.'],
                phrase: `clear ${convo.waPhoneNumber}`,
            };
        },
        run: (i, ctx) =>
            ctx.api('DELETE', `/api/admin/whatsapp/chats/${i.conversationId}/messages`),
    },
    {
        name: 'list_email_logs',
        group: 'WhatsApp',
        risk: 'read',
        description: 'Transactional email that went out, with delivery state. Use it to check whether a customer was actually emailed.',
        schema: {
            type: 'object',
            properties: { ...PAGE_PROPS, q: str('Recipient, subject or order number fragment.') },
        },
        label: () => 'List email logs',
        run: (i, ctx) => ctx.api('GET', '/api/admin/email-logs', { query: { limit: 20, ...i } }),
    },

    // ─────────────────────────────── Growth ──────────────────────────────────
    {
        name: 'list_promo_codes',
        group: 'Promo codes',
        risk: 'read',
        description: 'Every promo code with its type, value, usage and whether it is live.',
        schema: { type: 'object', properties: {} },
        label: () => 'List promo codes',
        run: (_i, ctx) => ctx.api('GET', '/api/admin/promo-codes'),
    },
    {
        name: 'promo_create',
        group: 'Promo codes',
        risk: 'write',
        description: 'Create a promo code. Live immediately unless isActive is false.',
        schema: {
            type: 'object',
            properties: {
                code: str('The code, e.g. DIWALI500. Stored uppercase.'),
                type: enumOf(['PERCENT', 'FIXED'], 'Percentage off, or a flat rupee amount off.'),
                value: num('Percent (1-100) or rupees off.'),
                isActive: bool('Live right away. Default true.'),
                maxUses: num('Total redemptions allowed. Omit for unlimited.'),
                expiresAt: str('Expiry date-time, ISO 8601. Omit for no expiry.'),
            },
            required: ['code', 'type', 'value'],
        },
        label: (i) => `Create promo ${i.code}`,
        preview: async (i) => ({
            title: `Create promo code ${String(i.code).toUpperCase()}`,
            detail: `${i.type === 'FIXED' ? `₹${i.value} off` : `${i.value}% off`}${
                i.maxUses ? ` · max ${i.maxUses} uses` : ' · unlimited uses'
            }${i.expiresAt ? ` · expires ${i.expiresAt}` : ' · no expiry'}`,
            warnings:
                i.isActive === false
                    ? ['Created inactive — nobody can redeem it yet.']
                    : ['Live as soon as this is approved: any customer who types it gets the discount.'],
        }),
        run: (i, ctx) => ctx.api('POST', '/api/admin/promo-codes', { body: i }),
    },
    {
        name: 'promo_update',
        group: 'Promo codes',
        risk: 'write',
        description: 'Change a promo code — its value, its limits, or switch it on and off.',
        schema: {
            type: 'object',
            properties: {
                promoId: str('The promo code id.'),
                code: str('Rename it.'),
                type: enumOf(['PERCENT', 'FIXED'], 'Discount type.'),
                value: num('New value.'),
                isActive: bool('Switch it on or off.'),
                maxUses: num('New redemption cap.'),
                expiresAt: str('New expiry, ISO 8601.'),
            },
            required: ['promoId'],
        },
        label: () => 'Update promo code',
        preview: async (i) => {
            const promo = await prisma.promoCode.findUnique({
                where: { id: String(i.promoId) },
                select: { code: true, type: true, value: true, isActive: true },
            });
            if (!promo) return missing('Promo code', String(i.promoId));
            const changes = Object.entries(i)
                .filter(([k]) => k !== 'promoId')
                .map(([k, v]) => `${k} → ${String(v)}`);
            return {
                title: `Update promo ${promo.code}`,
                detail: `currently ${promo.type} ${promo.value}, ${promo.isActive ? 'live' : 'off'}`,
                warnings: changes.length ? changes : ['Nothing to change.'],
            };
        },
        run: (i, ctx) => {
            const { promoId, ...rest } = i;
            return ctx.api('PATCH', `/api/admin/promo-codes/${promoId}`, { body: rest });
        },
    },
    {
        name: 'promo_delete',
        group: 'Promo codes',
        risk: 'destructive',
        description:
            'Delete a promo code. Switching it off with promo_update is almost always the better move, because deleting loses the record of what was given away.',
        schema: {
            type: 'object',
            properties: { promoId: str('The promo code id.') },
            required: ['promoId'],
        },
        label: () => 'Delete promo code',
        preview: async (i) => {
            const promo = await prisma.promoCode.findUnique({
                where: { id: String(i.promoId) },
                select: { code: true, type: true, value: true, usedCount: true },
            });
            if (!promo) return missing('Promo code', String(i.promoId));
            return {
                title: `Delete promo code ${promo.code}`,
                detail: `${promo.type} ${promo.value} · redeemed ${promo.usedCount ?? 0} times`,
                warnings: [
                    'Permanent.',
                    'Switching it off instead keeps the history of who used it.',
                ],
                phrase: `delete ${promo.code}`,
            };
        },
        run: (i, ctx) => ctx.api('DELETE', `/api/admin/promo-codes/${i.promoId}`),
    },

    // ─────────────────────────────── Doctors ─────────────────────────────────
    {
        name: 'list_doctors',
        group: 'Doctors',
        risk: 'read',
        description: 'The doctors who can log into the doctor panel, and whether each is active.',
        schema: { type: 'object', properties: {} },
        label: () => 'List doctors',
        run: (_i, ctx) => ctx.api('GET', '/api/admin/doctors'),
    },
    {
        name: 'doctor_update',
        group: 'Doctors',
        risk: 'write',
        description:
            "Change a doctor's details, or deactivate them so they stop receiving cases and can no longer sign in.",
        schema: {
            type: 'object',
            properties: {
                doctorId: str('The doctor id.'),
                name: str('New name.'),
                email: str('New sign-in email.'),
                phone: str('New phone number.'),
                registrationNumber: str('Medical registration number.'),
                isActive: bool('Active, or deactivated.'),
            },
            required: ['doctorId'],
        },
        label: () => 'Update doctor',
        preview: async (i) => {
            const doctor = await prisma.doctor.findUnique({
                where: { id: String(i.doctorId) },
                select: { name: true, email: true, isActive: true },
            });
            if (!doctor) return missing('Doctor', String(i.doctorId));
            return {
                title: `Update ${doctor.name}`,
                detail: `${doctor.email} · currently ${doctor.isActive ? 'active' : 'deactivated'}`,
                warnings:
                    i.isActive === false
                        ? ['Deactivating: they stop getting new cases and cannot sign in.']
                        : [],
            };
        },
        run: (i, ctx) => {
            const { doctorId, ...rest } = i;
            return ctx.api('PATCH', `/api/admin/doctors/${doctorId}`, { body: rest });
        },
    },

    // ─────────────────────────────── Waitlist ────────────────────────────────
    {
        name: 'list_waitlist',
        group: 'Waitlist',
        risk: 'read',
        description: 'The waitlist, newest first.',
        schema: {
            type: 'object',
            properties: { ...PAGE_PROPS, search: str('Name or phone fragment.') },
        },
        label: () => 'List waitlist',
        run: (i, ctx) => ctx.api('GET', '/api/admin/waitlist', { query: { limit: 25, ...i } }),
    },

    // ─────────────────────────────── Business ────────────────────────────────
    {
        name: 'business_stats',
        group: 'Overview',
        risk: 'read',
        description:
            'The dashboard numbers: customers, plans, orders, revenue and conversion through the funnel. Start here for "how are we doing" questions.',
        schema: { type: 'object', properties: {} },
        label: () => 'Read dashboard stats',
        run: (_i, ctx) => ctx.api('GET', '/api/admin/stats'),
    },

    // ─────────────────────────────── People: destructive ─────────────────────
    {
        name: 'person_delete',
        group: 'Customers',
        risk: 'destructive',
        description:
            'Delete a customer and everything attached to them — plans, orders, blood reports, consultations, WhatsApp history, questionnaire answers. Needs their phone number as well as their id, and the two must match. This is the most destructive thing here; prefer almost any alternative.',
        schema: {
            type: 'object',
            properties: {
                userId: str('The user id.'),
                phoneNumber: str('That user’s phone number, as a check on the id.'),
            },
            required: ['userId', 'phoneNumber'],
        },
        label: () => 'Delete customer',
        preview: async (i) => {
            const user = await prisma.user.findUnique({
                where: { id: String(i.userId) },
                select: {
                    name: true,
                    phoneNumber: true,
                    _count: {
                        select: { orders: true, ipds: true, bloodReports: true, consultations: true },
                    },
                },
            });
            if (!user) return missing('User', String(i.userId));

            const given = String(i.phoneNumber).replace(/\D/g, '').slice(-10);
            const actual = user.phoneNumber.replace(/\D/g, '').slice(-10);
            if (given !== actual) {
                return {
                    title: `Refused — the phone number does not match ${user.name}`,
                    detail: `Record on file ends ${actual.slice(-4)}; the request said ${given.slice(-4) || '—'}.`,
                    warnings: [
                        'This looks like the wrong person. Confirm who is meant before trying again.',
                    ],
                };
            }

            return {
                title: `Delete ${user.name} and all their data`,
                detail: `${user.phoneNumber} · ${user._count.orders} orders · ${user._count.ipds} plans · ${user._count.bloodReports} blood reports · ${user._count.consultations} consultations`,
                warnings: [
                    'Permanent and complete — paid orders and their history go too.',
                    'There is no undo and no export first.',
                ],
                phrase: `delete ${user.phoneNumber}`,
            };
        },
        run: async (i, ctx) => {
            // The endpoint takes the id alone, so the id/phone agreement is checked here, against
            // the row, before the call goes out.
            const user = await prisma.user.findUnique({
                where: { id: String(i.userId) },
                select: { phoneNumber: true },
            });
            if (!user) return { error: `No user with id ${i.userId}.` };
            const given = String(i.phoneNumber).replace(/\D/g, '').slice(-10);
            if (given !== user.phoneNumber.replace(/\D/g, '').slice(-10)) {
                return {
                    error:
                        'Refused: the phone number given does not belong to that user id. Nothing was deleted.',
                };
            }
            return ctx.api('DELETE', '/api/admin/users', { query: { id: i.userId } });
        },
    },
];

export const TOOLS_BY_NAME: Map<string, AgentTool> = new Map(TOOLS.map((t) => [t.name, t]));

/** The capability list the UI shows, grouped the way the sidebar is. */
export function toolCatalogue(): { group: string; tools: { name: string; risk: string; description: string }[] }[] {
    const groups = new Map<string, { name: string; risk: string; description: string }[]>();
    for (const tool of TOOLS) {
        const list = groups.get(tool.group) ?? [];
        list.push({ name: tool.name, risk: tool.risk, description: tool.description });
        groups.set(tool.group, list);
    }
    return [...groups.entries()].map(([group, tools]) => ({ group, tools }));
}
