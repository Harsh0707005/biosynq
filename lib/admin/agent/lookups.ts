/**
 * The agent's reads.
 *
 * These run on Prisma rather than through an admin endpoint, for one reason: shape. The panel's
 * list endpoints answer the questions a table asks — a page of rows, filtered and sorted — and
 * the detail endpoints answer with everything a screen could need, including the 29 kB
 * `clinicalEvaluation` blob. Neither is what you want to hand a model to answer "where is
 * Apar's plan stuck". So the reads below are written for that: resolve a person from whatever
 * the admin called them, then one compact picture per entity, with ids attached so the next
 * step has something to act on.
 *
 * Everything here is read-only. The writes all go out through the real endpoints.
 */

import { prisma } from '@/lib/prisma/db';
import { getAdminApproval } from '@/lib/ipd/adminApproval';
import { RELEASED_IPD_STATES } from '@/lib/ipd/pickLatestReleasedIpd';
import { PAID_KIT_ORDER_STATUSES } from '@/lib/payment/foundersDiscount';
import { stackToDynamicItems } from '@/lib/pricing/resolveStackPricing';
import { getIstClock } from '@/lib/time/ist';
import {
    ADMIN_STAGE_LABELS,
    deriveAdminStage,
    recalibrationPhase,
} from '@/lib/journey/adminStage';
import {
    deriveJourneyStatusForUser,
    journeyStatusLabel,
} from '@/lib/journey/userJourneyStatus';

const PAID_KIT = new Set<string>(PAID_KIT_ORDER_STATUSES);
const isPaidKit = (o: { uvOrderId: string | null; status: string }) =>
    o.uvOrderId != null && PAID_KIT.has(o.status);

const digitsOf = (value: string) => value.replace(/\D/g, '');
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const asRecord = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** cuids are 25 chars of [a-z0-9] starting with c — close enough to tell an id from a name. */
const looksLikeId = (value: string) => /^c[a-z0-9]{20,}$/i.test(value.trim());

// ── People ───────────────────────────────────────────────────────────────────

export interface PersonMatch {
    userId: string;
    name: string;
    phoneNumber: string;
    email: string | null;
    age: number | null;
    gender: string | null;
    uvPatientId: string | null;
    joinedAt: string | null;
}

/**
 * Resolves whatever the admin called someone into candidate ids.
 *
 * Deliberately returns a list even for an exact match. Two customers share a first name often
 * enough that an agent which silently picked the first would eventually act on the wrong
 * person, and that mistake is invisible until it reaches them.
 */
export async function findPerson(query: string, limit = 8): Promise<{
    query: string;
    matchCount: number;
    matches: PersonMatch[];
    note?: string;
}> {
    const q = query.trim();
    if (!q) return { query, matchCount: 0, matches: [], note: 'Empty search.' };

    const digits = digitsOf(q);
    const where = looksLikeId(q)
        ? { OR: [{ id: q }, { uvPatientId: q }] }
        : {
              OR: [
                  { name: { contains: q, mode: 'insensitive' as const } },
                  { email: { contains: q, mode: 'insensitive' as const } },
                  { uvPatientId: { contains: q, mode: 'insensitive' as const } },
                  ...(digits.length >= 4 ? [{ phoneNumber: { contains: digits.slice(-10) } }] : []),
              ],
          };

    const [matchCount, rows] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit,
            select: {
                id: true,
                name: true,
                phoneNumber: true,
                email: true,
                age: true,
                gender: true,
                uvPatientId: true,
                createdAt: true,
            },
        }),
    ]);

    return {
        query: q,
        matchCount,
        matches: rows.map((u) => ({
            userId: u.id,
            name: u.name,
            phoneNumber: u.phoneNumber,
            email: u.email,
            age: u.age,
            gender: u.gender,
            uvPatientId: u.uvPatientId,
            joinedAt: iso(u.createdAt),
        })),
        ...(matchCount > rows.length
            ? { note: `${matchCount} people match; showing the ${rows.length} most recent.` }
            : {}),
    };
}

/**
 * One person, whole.
 *
 * The stage is derived exactly as the Users list derives it — the same journey call, the same
 * recalibration-phase call with the same inputs — so the agent and the table never disagree
 * about which month somebody is on.
 */
export async function personOverview(userId: string): Promise<unknown> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            name: true,
            phoneNumber: true,
            whatsappNumber: true,
            email: true,
            age: true,
            gender: true,
            heightCm: true,
            weightKg: true,
            uvPatientId: true,
            addressLine: true,
            addressCity: true,
            addressState: true,
            addressPincode: true,
            hasCompletedOnboarding: true,
            hasCompletedQuiz: true,
            hasCompletedQuizPart1: true,
            hasCompletedQuizPart2: true,
            day1StartDate: true,
            whatsappRemindersEnabled: true,
            createdAt: true,
            updatedAt: true,
        },
    });
    if (!user) return { error: `No user with id ${userId}.` };

    const [orders, bloodReports, ipds, consultations, recalibrations, skips, releasedCycles, conversation] =
        await Promise.all([
            prisma.order.findMany({
                where: { userId },
                orderBy: { createdAt: 'desc' },
                take: 20,
                select: {
                    id: true,
                    uvOrderId: true,
                    status: true,
                    amount: true,
                    promoCode: true,
                    trackingNumber: true,
                    createdAt: true,
                    dispatchedAt: true,
                    deliveryDate: true,
                    shippingCity: true,
                    nimbuspostShipment: true,
                    rapidshypShipment: true,
                    shiprocketShipment: true,
                },
            }),
            prisma.bloodReport.findMany({
                where: { userId },
                orderBy: { createdAt: 'desc' },
                take: 10,
                select: {
                    id: true,
                    reportType: true,
                    status: true,
                    fileUrl: true,
                    appointmentDate: true,
                    redcliffeBookingId: true,
                    redcliffeStatus: true,
                    results: true,
                    textualExtract: true,
                    createdAt: true,
                    updatedAt: true,
                },
            }),
            prisma.iPD.findMany({
                where: { userId },
                orderBy: { version: 'desc' },
                take: 12,
                select: {
                    id: true,
                    version: true,
                    state: true,
                    reportType: true,
                    cycleNumber: true,
                    foundersDiscount: true,
                    clinicalEvaluation: true,
                    labs: true,
                    createdAt: true,
                    updatedAt: true,
                },
            }),
            prisma.consultation.findMany({
                where: { userId },
                orderBy: { createdAt: 'desc' },
                take: 10,
                select: {
                    id: true,
                    status: true,
                    preferredDate: true,
                    scheduledDate: true,
                    notes: true,
                    createdAt: true,
                },
            }),
            prisma.recalibration.findMany({
                where: { userId },
                select: { cycleNumber: true, status: true, submittedAt: true },
            }),
            prisma.trackerSkip.findMany({ where: { userId }, select: { dateKey: true } }),
            prisma.iPD.findMany({
                where: { userId, state: { in: RELEASED_IPD_STATES } },
                select: { cycleNumber: true },
                distinct: ['cycleNumber'],
            }),
            prisma.whatsAppConversation.findFirst({
                where: { userId },
                orderBy: { updatedAt: 'desc' },
                select: { id: true, waPhoneNumber: true, updatedAt: true },
            }),
        ]);

    const latestIpd = ipds[0] ?? null;
    const journeyStatus = deriveJourneyStatusForUser({
        hasCompletedQuiz: user.hasCompletedQuiz,
        updatedAt: user.updatedAt,
        day1StartDate: user.day1StartDate,
        orders,
        bloodReports,
        ipd: latestIpd,
    });

    const paidKits = orders.filter(isPaidKit);
    const latestPaid = paidKits[0] ?? null;
    const nextCycle = paidKits.length + 1;
    const recal = recalibrationPhase({
        paidKitCount: paidKits.length,
        day1StartDate: user.day1StartDate,
        latestPaidAt: latestPaid?.createdAt ?? null,
        latestDeliveredAt: latestPaid?.deliveryDate ?? null,
        skips: new Set(skips.map((s) => s.dateKey)),
        recalStatus: recalibrations.find((r) => r.cycleNumber === nextCycle)?.status ?? null,
        nextCycleReleased: releasedCycles.some((r) => r.cycleNumber === nextCycle),
        todayKey: getIstClock().dateKey,
    });
    const stage = deriveAdminStage(journeyStatus, recal);

    return {
        userId: user.id,
        name: user.name,
        phoneNumber: user.phoneNumber,
        whatsappNumber: user.whatsappNumber,
        email: user.email,
        age: user.age,
        gender: user.gender,
        heightCm: user.heightCm,
        weightKg: user.weightKg,
        uvPatientId: user.uvPatientId,
        address: [user.addressLine, user.addressCity, user.addressState, user.addressPincode]
            .filter(Boolean)
            .join(', ') || null,
        joinedAt: iso(user.createdAt),

        stage: stage ? { key: stage, label: ADMIN_STAGE_LABELS[stage] } : null,
        journeyStatus: { key: journeyStatus, label: journeyStatusLabel(journeyStatus) },
        renewal: { phase: recal.phase, cycleNumber: recal.cycleNumber },

        questionnaire: {
            onboarded: user.hasCompletedOnboarding,
            complete: user.hasCompletedQuiz,
            part1: user.hasCompletedQuizPart1,
            part2: user.hasCompletedQuizPart2,
        },
        day1StartDate: iso(user.day1StartDate),
        whatsappRemindersEnabled: user.whatsappRemindersEnabled,
        whatsappConversation: conversation
            ? { conversationId: conversation.id, phone: conversation.waPhoneNumber }
            : null,

        plans: ipds.map((ipd) => {
            const approval = getAdminApproval(ipd.clinicalEvaluation);
            const ce = asRecord(ipd.clinicalEvaluation);
            return {
                ipdId: ipd.id,
                version: ipd.version,
                cycleNumber: ipd.cycleNumber,
                state: ipd.state,
                reportType: ipd.reportType,
                foundersDiscount: ipd.foundersDiscount,
                releasedToDoctors: approval.adminApproved,
                doctorApproved: ce?.doctorApproved === true,
                releasedToUser: ce?.releasedToUser === true,
                hasLabs: ipd.labs != null,
                createdAt: iso(ipd.createdAt),
                updatedAt: iso(ipd.updatedAt),
            };
        }),

        orders: orders.map((o) => ({
            orderId: o.id,
            uvOrderId: o.uvOrderId,
            status: o.status,
            amount: o.amount,
            promoCode: o.promoCode,
            paidKit: isPaidKit(o),
            trackingNumber: o.trackingNumber,
            courierBooked: [
                o.nimbuspostShipment ? 'NimbusPost' : null,
                o.rapidshypShipment ? 'RapidShyp' : null,
                o.shiprocketShipment ? 'Shiprocket' : null,
            ].filter(Boolean),
            city: o.shippingCity,
            placedAt: iso(o.createdAt),
            dispatchedAt: iso(o.dispatchedAt),
            deliveredAt: iso(o.deliveryDate),
        })),

        bloodReports: bloodReports.map((b) => ({
            reportId: b.id,
            type: b.reportType,
            status: b.status,
            hasFile: Boolean(b.fileUrl),
            hasValues: b.results != null || Boolean(b.textualExtract),
            appointmentDate: iso(b.appointmentDate),
            redcliffe: b.redcliffeBookingId
                ? { bookingId: b.redcliffeBookingId, status: b.redcliffeStatus }
                : null,
            createdAt: iso(b.createdAt),
        })),

        consultations: consultations.map((c) => ({
            consultationId: c.id,
            status: c.status,
            preferredDate: iso(c.preferredDate),
            scheduledDate: iso(c.scheduledDate),
            notes: c.notes,
            requestedAt: iso(c.createdAt),
        })),

        recalibrations: recalibrations.map((r) => ({
            cycleNumber: r.cycleNumber,
            status: r.status,
            submittedAt: iso(r.submittedAt),
        })),
    };
}

// ── Plans ────────────────────────────────────────────────────────────────────

/**
 * One plan: where it sits in the review chain, what is on the stack, what changed.
 *
 * The stack comes back as names and dosages only. The agent's job is to move plans through
 * review and answer questions about them, and the full clinical evaluation is both too large
 * to hand over and not something a chat message should be rewriting.
 */
export async function planSummary(ipdId: string): Promise<unknown> {
    const ipd = await prisma.iPD.findUnique({
        where: { id: ipdId },
        select: {
            id: true,
            userId: true,
            version: true,
            state: true,
            reportType: true,
            cycleNumber: true,
            foundersDiscount: true,
            clinicalEvaluation: true,
            pricing: true,
            labs: true,
            createdAt: true,
            updatedAt: true,
            user: { select: { name: true, phoneNumber: true } },
        },
    });
    if (!ipd) return { error: `No plan with id ${ipdId}.` };

    const ce = asRecord(ipd.clinicalEvaluation) ?? {};
    const approval = getAdminApproval(ipd.clinicalEvaluation);
    const rawStack = asRecord(ce.stack);
    const stack = rawStack
        ? stackToDynamicItems({
              mandatory: Array.isArray(rawStack.mandatory) ? rawStack.mandatory : [],
              optional: Array.isArray(rawStack.optional) ? rawStack.optional : [],
          })
        : [];
    const mandatoryCount = Array.isArray(rawStack?.mandatory) ? rawStack!.mandatory.length : 0;

    const changeLogs = await prisma.iPDChangeLog.findMany({
        where: { ipdId },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: { actor: true, action: true, summary: true, createdAt: true },
    });

    const pricing = asRecord(ipd.pricing);

    return {
        ipdId: ipd.id,
        userId: ipd.userId,
        userName: ipd.user.name,
        userPhone: ipd.user.phoneNumber,
        version: ipd.version,
        cycleNumber: ipd.cycleNumber,
        state: ipd.state,
        reportType: ipd.reportType,
        foundersDiscount: ipd.foundersDiscount,
        review: {
            releasedToDoctors: approval.adminApproved,
            releasedToDoctorsAt: approval.adminApprovedAt,
            doctorApproved: ce.doctorApproved === true,
            doctorApprovedAt: typeof ce.doctorApprovedAt === 'string' ? ce.doctorApprovedAt : null,
            doctorName: typeof ce.doctorApprovedByName === 'string' ? ce.doctorApprovedByName : null,
            doctorNote: typeof ce.doctorNote === 'string' ? ce.doctorNote : null,
            recordedByAdmin: ce.doctorApprovalRecordedByAdmin === true,
            escalationPending: ce.escalationPending === true,
            releasedToUser: ce.releasedToUser === true,
        },
        hasLabs: ipd.labs != null,
        stack: {
            itemCount: stack.length,
            mandatoryCount,
            optionalCount: Math.max(0, stack.length - mandatoryCount),
            items: stack.slice(0, 40).map((item, index) => ({
                sku: item.skuCode,
                name: item.name,
                dosagePerDay: item.dosagePerDay ?? null,
                mandatory: index < mandatoryCount,
            })),
        },
        pricing: pricing
            ? {
                  total: pricing.total ?? pricing.grandTotal ?? null,
                  currency: pricing.currency ?? 'INR',
              }
            : null,
        createdAt: iso(ipd.createdAt),
        updatedAt: iso(ipd.updatedAt),
        recentChanges: changeLogs.map((log) => ({
            at: iso(log.createdAt),
            actor: log.actor,
            action: log.action,
            summary: log.summary,
        })),
    };
}

// ── Orders ───────────────────────────────────────────────────────────────────

export async function findOrder(query: string, limit = 8): Promise<unknown> {
    const q = query.trim();
    if (!q) return { query, matches: [] };

    const digits = digitsOf(q);
    const rows = await prisma.order.findMany({
        where: {
            OR: [
                { id: q },
                { uvOrderId: { contains: q, mode: 'insensitive' } },
                { trackingNumber: { contains: q, mode: 'insensitive' } },
                { user: { name: { contains: q, mode: 'insensitive' } } },
                ...(digits.length >= 4
                    ? [{ user: { phoneNumber: { contains: digits.slice(-10) } } }]
                    : []),
            ],
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: {
            id: true,
            uvOrderId: true,
            status: true,
            amount: true,
            trackingNumber: true,
            createdAt: true,
            user: { select: { id: true, name: true, phoneNumber: true } },
        },
    });

    return {
        query: q,
        matches: rows.map((o) => ({
            orderId: o.id,
            uvOrderId: o.uvOrderId,
            status: o.status,
            amount: o.amount,
            trackingNumber: o.trackingNumber,
            placedAt: iso(o.createdAt),
            userId: o.user.id,
            userName: o.user.name,
            userPhone: o.user.phoneNumber,
        })),
    };
}

export async function orderDetail(orderId: string): Promise<unknown> {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: {
            id: true,
            uvOrderId: true,
            userId: true,
            status: true,
            amount: true,
            currency: true,
            promoCode: true,
            discountAmount: true,
            paymentId: true,
            paymentGateway: true,
            trackingNumber: true,
            labelPrinted: true,
            opsNotes: true,
            qcChecks: true,
            paidStackSnapshot: true,
            shippingName: true,
            shippingPhone: true,
            shippingAddress: true,
            shippingCity: true,
            shippingState: true,
            shippingPincode: true,
            nimbuspostShipment: true,
            nimbuspostBookingError: true,
            rapidshypShipment: true,
            rapidshypBookingError: true,
            shiprocketShipment: true,
            shiprocketBookingError: true,
            createdAt: true,
            dispatchedAt: true,
            deliveryDate: true,
            day1ConfirmedAt: true,
            user: { select: { name: true, phoneNumber: true, email: true } },
        },
    });
    if (!order) return { error: `No order with id ${orderId}.` };

    const shipmentOf = (raw: unknown, courier: string) => {
        const s = asRecord(raw);
        if (!s) return null;
        return {
            courier,
            awb: s.awb ?? null,
            courierName: s.courierName ?? null,
            bookedAt: s.bookedAt ?? null,
            trackingUrl: s.trackingURL ?? s.trackingUrl ?? null,
            labelUrl: s.labelURL ?? s.labelUrl ?? null,
        };
    };

    const stack = Array.isArray(order.paidStackSnapshot)
        ? (order.paidStackSnapshot as unknown[])
        : [];

    return {
        orderId: order.id,
        uvOrderId: order.uvOrderId,
        userId: order.userId,
        customer: {
            name: order.user.name,
            phone: order.user.phoneNumber,
            email: order.user.email,
        },
        status: order.status,
        amount: order.amount,
        currency: order.currency,
        promoCode: order.promoCode,
        discountAmount: order.discountAmount,
        payment: { gateway: order.paymentGateway, paymentId: order.paymentId },
        delivery: {
            name: order.shippingName,
            phone: order.shippingPhone,
            address: order.shippingAddress,
            city: order.shippingCity,
            state: order.shippingState,
            pincode: order.shippingPincode,
        },
        ops: {
            trackingNumber: order.trackingNumber,
            labelPrinted: order.labelPrinted,
            notes: order.opsNotes,
            qcChecks: order.qcChecks,
        },
        shipments: [
            shipmentOf(order.nimbuspostShipment, 'NimbusPost'),
            shipmentOf(order.rapidshypShipment, 'RapidShyp'),
            shipmentOf(order.shiprocketShipment, 'Shiprocket'),
        ].filter(Boolean),
        bookingErrors: [
            order.nimbuspostBookingError ? `NimbusPost: ${order.nimbuspostBookingError}` : null,
            order.rapidshypBookingError ? `RapidShyp: ${order.rapidshypBookingError}` : null,
            order.shiprocketBookingError ? `Shiprocket: ${order.shiprocketBookingError}` : null,
        ].filter(Boolean),
        itemCount: stack.length,
        placedAt: iso(order.createdAt),
        dispatchedAt: iso(order.dispatchedAt),
        deliveredAt: iso(order.deliveryDate),
        day1ConfirmedAt: iso(order.day1ConfirmedAt),
    };
}
