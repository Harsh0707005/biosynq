import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { isConsultationDoneStatus, isConsultationPendingStatus } from '@/lib/consultation/status';
import { calculateDynamicPricing } from '@/lib/pricing/dynamicPricing';
import {
    ensureSkuMasterLoaded,
    monthlyCompetitionMRPWithDailyUnits,
    parseDailyUnitsFromDosage,
} from '@/lib/pricing/skuMaster';
import { stackToDynamicItems } from '@/lib/pricing/resolveStackPricing';
import { computeKitCheckoutTotals } from '@/lib/pricing/kitCheckoutPricing';
import { getEffectiveFinalMrp } from '@/lib/pricing/adminOverride';
import { resolveStoredFileUrl } from '@/lib/storage/resolveFileUrl';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { pickLatestReleasedIpd } from '@/lib/ipd/pickLatestReleasedIpd';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { getKitConfirmationState } from '@/lib/plan/kitConfirmation';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';
import { getRecalibrationState } from '@/lib/recalibration/service';
import { MONTHLY_KIT_PRICE_INR } from '@/lib/plan/pricing';
import { countPaidKitOrders } from '@/lib/payment/foundersDiscount';

export async function GET(req: NextRequest) {
    try {
        await ensureSkuMasterLoaded();
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            include: {
                questionnaireResponse: {
                    select: { responses: true },
                },
                bloodReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 25,
                },
                secondaryQuizResponses: true,
                consultations: {
                    where: {
                        status: { not: 'cancelled' },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 8,
                },
                quizResponses: {
                    where: { section: 'lifestyle' },
                },
                healthReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
                orders: {
                    orderBy: { createdAt: 'desc' },
                },
            },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // 1. Blood reports — latest row + lab submission lock (upload or Thyrocare request)
        const bloodRows = user.bloodReports;
        const uploadedReport = bloodRows.find((r) => r.reportType === 'uploaded');
        const thyrocareLatest = bloodRows.find(
            (r) => r.reportType === 'thyrocare' && r.status !== 'cancelled',
        );
        const latest =
            bloodRows.find((r) => !(r.reportType === 'thyrocare' && r.status === 'cancelled')) ??
            null;

        let bloodTestStatus = 'pending';
        let bloodTestDate: string | null = null;

        if (latest) {
            bloodTestStatus = latest.status;
            if (latest.reportType === 'thyrocare' && latest.appointmentDate) {
                bloodTestDate = latest.appointmentDate.toISOString();
            }
        }

        const labSubmissionLocked = Boolean(uploadedReport || thyrocareLatest);

        let bloodLab: {
            locked: boolean;
            variant: 'uploaded' | 'thyrocare' | null;
            headline: string;
            detail: string;
            updatedAt: string | null;
            reportUrl: string | null;
            canReschedule?: boolean;
            requestedDate?: string | null;
            requestedTime?: string | null;
            collectionAddress?: string | null;
        } = {
            locked: false,
            variant: null,
            headline: '',
            detail: '',
            updatedAt: null,
            reportUrl: null,
        };

        if (uploadedReport) {
            bloodLab = {
                locked: true,
                variant: 'uploaded',
                headline: 'Blood report uploaded',
                detail: 'Your file is saved. We will use it to refine your plan.',
                updatedAt: uploadedReport.updatedAt.toISOString(),
                reportUrl: await resolveStoredFileUrl(uploadedReport.fileUrl).catch(() => null),
            };
        } else if (thyrocareLatest) {
            const st = thyrocareLatest.status;
            const appt = thyrocareLatest.appointmentDate;
            const apptLine = appt
                ? `Preferred slot: ${appt.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                : '';
            let detail = '';
            if (st === 'scheduled') {
                detail = apptLine || 'Home collection has been scheduled.';
            } else if (st === 'pending') {
                detail = 'Request received. We will confirm your collection slot via WhatsApp.';
            } else if (st === 'sample_collected' || st === 'processing') {
                detail = 'Your sample is being processed at the lab.';
            } else if (st === 'completed' || st === 'analyzed') {
                detail = 'Lab results are in and linked to your profile.';
            } else {
                detail = 'Your blood test request is on file.';
            }
            bloodLab = {
                locked: true,
                variant: 'thyrocare',
                headline:
                    st === 'scheduled'
                        ? 'Home collection scheduled'
                        : st === 'pending'
                          ? 'Blood test requested'
                          : st === 'sample_collected' || st === 'processing'
                            ? 'Sample at the lab'
                            : st === 'completed' || st === 'analyzed'
                              ? 'Lab complete'
                              : 'Blood test',
                detail,
                updatedAt: thyrocareLatest.updatedAt.toISOString(),
                reportUrl: thyrocareLatest.fileUrl
                    ? await resolveStoredFileUrl(thyrocareLatest.fileUrl).catch(() => null)
                    : null,
                canReschedule: st === 'scheduled',
                requestedDate: thyrocareLatest.requestedDate,
                requestedTime: thyrocareLatest.requestedTime,
                collectionAddress: thyrocareLatest.collectionAddress,
            };
        }

        // 2. Analyze Secondary Quiz Progress
        const requiredCategories = ['diet', 'activity', 'medical', 'lifestyle'];
        const completedCategories = new Set(
            user.secondaryQuizResponses.map(r => r.category)
        );
        const secondaryCompletionPercentage = Math.round(
            (completedCategories.size / requiredCategories.length) * 100
        );

        // 3. Consultation (pending blocks new bookings until admin marks done)
        const pendingConsultation = user.consultations.find((c) => isConsultationPendingStatus(c.status));
        const latestConsultation = user.consultations[0] ?? null;
        const canBookConsultation = !pendingConsultation;

        let consultationUiStatus: 'none' | 'pending' | 'done' = 'none';
        let consultationId: string | null = null;
        let consultationPreferredDate: string | null = null;
        let consultationCreatedAt: string | null = null;

        if (pendingConsultation) {
            consultationUiStatus = 'pending';
            consultationId = pendingConsultation.id;
            consultationPreferredDate = pendingConsultation.preferredDate?.toISOString() ?? null;
            consultationCreatedAt = pendingConsultation.createdAt.toISOString();
        } else if (latestConsultation && isConsultationDoneStatus(latestConsultation.status)) {
            consultationUiStatus = 'done';
            consultationId = latestConsultation.id;
            consultationPreferredDate = latestConsultation.preferredDate?.toISOString() ?? null;
            consultationCreatedAt = latestConsultation.createdAt.toISOString();
        }

        // 4. Get Health Report Data
        let reportData = null;
        let hasUserReport = false;
        if (user.healthReports.length > 0) {
            const report = user.healthReports[0];
            const np = report.nutrientPlan as Record<string, any> | null;
            hasUserReport = Boolean(np?.userReport?.htmlContent) && ((np?.userReport?.templateVersion ?? 1) >= 2);
            reportData = {
                scores: {
                    energyScore: report.energyScore,
                    sleepScore: report.sleepScore,
                    stressScore: report.stressScore,
                    gutScore: report.gutScore,
                    skinHairScore: report.skinHairScore,
                    hormonalScore: report.hormonalScore,
                    overallScore: report.overallScore,
                },
                deficiencies: report.deficiencies,
                nutrientPlan: report.nutrientPlan,
            };
        }

        // 4b. Get IPD stack (doctor-curated, with dosages) — single query, best state picked in memory
        let ipdStack: { mandatory: any[]; optional: any[] } | null = null;
        let mandatoryBasePrice: number | null = null;
        let optionalAddonsTotal: number | null = null;

        const allIpds = await prisma.iPD.findMany({
            where: { userId: session.userId },
            orderBy: { version: 'desc' },
            take: 10,
            select: { clinicalEvaluation: true, foundersDiscount: true, state: true, pricing: true },
        });
        const latestApprovedIpd = pickLatestReleasedIpd(allIpds) || allIpds[0] || null;
        // The report page is generated from a released plan, on first request if it was never
        // stored. Offering it only when a copy already existed meant a plan released while the
        // generation step failed or lagged simply had no report, until something else produced one.
        if (pickLatestReleasedIpd(allIpds)) hasUserReport = true;
        // Latest IPD (any state) for routing
        const latestIpd = allIpds[0] ?? null;

        if (latestApprovedIpd?.clinicalEvaluation) {
            const ce = latestApprovedIpd.clinicalEvaluation as Record<string, any>;
            const stack = ce.stack;
            if (stack && Array.isArray(stack.mandatory)) {
                const { getSkuMaster } = await import('@/lib/pricing/skuMasterLoader');
                const skuMaster = getSkuMaster();
                const enrichItem = (item: any) => {
                    const sku = skuMaster[item.skuCode as string];
                    return {
                        ...item,
                        subText: sku?.subText ?? null,
                        competitionMRP30d: sku
                            ? Math.round(
                                  monthlyCompetitionMRPWithDailyUnits(
                                      sku.skuCode,
                                      parseDailyUnitsFromDosage(
                                          item.dosagePerDay ?? item.dosage,
                                          sku.defaultDailyUnits,
                                      ),
                                      skuMaster,
                                  ),
                              )
                            : null,
                    };
                };
                const mandatory = (stack.mandatory as any[]).map(enrichItem);
                const optional = Array.isArray(stack.optional)
                    ? (stack.optional as any[]).map(enrichItem)
                    : [];
                ipdStack = { mandatory, optional };

                // Anchor on the IPD's stored finalMRP (whole-stack price at generation time) and
                // derive core = finalMRP − all optional add-ons, so "core + add-ons" always sums
                // back to finalMRP — same formula used at checkout (see kitCheckoutPricing.ts).
                const storedP = latestApprovedIpd.pricing as Record<string, any> | null;
                const storedFinalMRP = getEffectiveFinalMrp(storedP);
                const storedConfig = storedP?.pricingConfig as Parameters<typeof computeKitCheckoutTotals>[5];

                try {
                    const totals = computeKitCheckoutTotals(
                        mandatory,
                        optional,
                        optional.map((item: any) => String(item.skuCode || '')),
                        skuMaster,
                        storedFinalMRP,
                        storedConfig,
                    );
                    mandatoryBasePrice = Math.round(totals.corePrice);
                    if (optional.length > 0) {
                        optionalAddonsTotal = Math.round(totals.totalOptionalAddon);
                    }
                } catch {
                    mandatoryBasePrice = null;
                }
                if (
                    latestApprovedIpd.foundersDiscount &&
                    mandatoryBasePrice != null &&
                    !user.orders.some(
                        (o) =>
                            o.uvOrderId != null &&
                            [
                                'NEW', 'IN_PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED',
                                'PRINTED', 'PACKING', 'QC_PASSED', 'INVOICED', 'ACTIVE',
                                'completed', 'processing', 'dispatched', 'delivered',
                            ].includes(o.status),
                    )
                ) {
                    mandatoryBasePrice = Math.max(0, mandatoryBasePrice - 1000);
                }
            }
        }

        // 4c. Paid kit stack — what the user actually selected & paid for (from checkout
        // snapshot), not the full doctor-recommended list shown pre-payment.
        let paidKitStack: { mandatory: any[]; optional: any[] } | null = null;
        const PAID_ORDER_STATUSES = [
            'NEW', 'IN_PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED',
            'PRINTED', 'PACKING', 'QC_PASSED', 'INVOICED', 'ACTIVE',
            'completed', 'processing', 'dispatched', 'delivered',
        ];
        const latestPaidOrder = user.orders.find(
            (o: any) => o.uvOrderId != null && PAID_ORDER_STATUSES.includes(o.status),
        );
        // The package payment is not a choice of supplements. Until the person has confirmed what the
        // doctor released, there is nothing they "chose & paid for", and the fallback below would
        // otherwise present the doctor's whole list as if they had.
        const rawPackageSnapshot = latestPaidOrder?.paidStackSnapshot as
            | { checkoutKind?: unknown; confirmedAt?: unknown }
            | null
            | undefined;
        const unconfirmedPackage =
            rawPackageSnapshot?.checkoutKind === 'flat_package' && !rawPackageSnapshot?.confirmedAt;

        if (latestPaidOrder && !unconfirmedPackage) {
            const snapshot = parsePaidStackSnapshot(latestPaidOrder.paidStackSnapshot);
            const { getSkuMaster } = await import('@/lib/pricing/skuMasterLoader');
            const skuMaster = getSkuMaster();
            const enrichItem = (item: any) => {
                const sku = skuMaster[item.skuCode as string];
                return { ...item, subText: sku?.subText ?? null };
            };
            if (snapshot) {
                paidKitStack = {
                    mandatory: snapshot.mandatory.map(enrichItem),
                    optional: snapshot.optional.map(enrichItem),
                };
            } else if (ipdStack) {
                // No checkout snapshot on this (older) order — show core only, since we
                // don't know which optional add-ons, if any, were actually paid for.
                paidKitStack = { mandatory: ipdStack.mandatory, optional: [] };
            }
        }

        // 4d. Prefill address for the checkout step — structured from the user's latest
        // Thyrocare home-collection booking, if any (WhatsApp bookings only have a free-text
        // fullAddress with no discrete parts, so city/state/pincode stay null in that case).
        const thyrocareAddress = await getLatestThyrocareAddress(session.userId);
        // The address given on the plan page comes first: it is the one the person typed for us
        // most recently, and is kept in step with any change they made when booking blood work.
        const savedAddress = user.addressLine?.trim()
            ? {
                  mainAddress: user.addressLine,
                  city: user.addressCity ?? null,
                  state: user.addressState ?? null,
                  pincode: user.addressPincode ?? null,
              }
            : null;
        const checkoutAddressPrefill = savedAddress
            ? savedAddress
            : thyrocareAddress
              ? {
                    mainAddress: thyrocareAddress.mainAddress ?? thyrocareAddress.fullAddress,
                    city: thyrocareAddress.city,
                    state: thyrocareAddress.state,
                    pincode: thyrocareAddress.pincode,
                }
              : null;

        // 5. Get Quiz Responses for Health Profile
        const quizResponsesMap: Record<string, any> = {};
        user.quizResponses.forEach((r: any) => {
            quizResponsesMap[r.questionId] = r.answer;
        });

        // Goals may exist only on QuestionnaireResponse (older signups); merge if missing from QuizResponse
        const qnr = user.questionnaireResponse?.responses;
        if (qnr && typeof qnr === 'object' && qnr !== null) {
            const raw = qnr as Record<string, unknown>;
            if (quizResponsesMap.goals === undefined && raw.goals && typeof raw.goals === 'object') {
                quizResponsesMap.goals = raw.goals;
            }
            if (
                quizResponsesMap.primary_goal === undefined &&
                typeof raw.primaryGoal === 'string' &&
                raw.primaryGoal.trim().length > 0
            ) {
                quizResponsesMap.primary_goal = raw.primaryGoal;
            }
        }

        // 6. Get Secondary Quiz Responses
        const secondaryResponses: Record<string, any> = {};
        user.secondaryQuizResponses.forEach((r: any) => {
            if (!secondaryResponses[r.category]) {
                secondaryResponses[r.category] = {};
            }
            secondaryResponses[r.category][r.questionId] = r.answer;
        });

        // 7. Get Orders/Kits
        const orders = user.orders.map((order: any) => ({
            id: order.id,
            status: order.status,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
            amount: order.amount,
            trackingNumber: order.trackingNumber,
            labelPrinted: order.labelPrinted,
            dispatchedAt: order.dispatchedAt,
            deliveryDate: order.deliveryDate,
            uvOrderId: order.uvOrderId ?? null,
            day1ConfirmedAt: order.day1ConfirmedAt ?? null,
        }));

        // Kit pricing — read from IPD stored pricing (source of truth).
        // The IPD was priced at generation time with the live rulebook config;
        // recalculating at runtime risks using a different config and drifting.
        let kitPayment: {
            amount: number | null;
            tier: string | null;
            currency: 'INR';
        } = { amount: null, tier: null, currency: 'INR' };
        try {
            const storedPricing = latestApprovedIpd?.pricing as Record<string, any> | null;
            const storedFinalMRP = getEffectiveFinalMrp(storedPricing);

            if (storedFinalMRP) {
                const storedTier = storedPricing?.finalTier;
                const tier =
                    storedTier && ['Baseline', 'Priority', 'Complex', 'Critical'].includes(storedTier)
                        ? storedTier
                        : 'Kit';
                kitPayment = { amount: storedFinalMRP, tier, currency: 'INR' };
            } else {
                // Old IPD with no stored price — fall back to recalculation.
                const ce = latestApprovedIpd?.clinicalEvaluation as Record<string, any> | null;
                const stack = ce?.stack;
                if (stack) {
                    const { getSkuMaster } = await import('@/lib/pricing/skuMasterLoader');
                    const skuMaster = getSkuMaster();
                    const dynamicItems = stackToDynamicItems({ mandatory: stack.mandatory ?? [], optional: stack.optional ?? [] });
                    if (dynamicItems.length > 0) {
                        const dyn = calculateDynamicPricing(dynamicItems, skuMaster);
                        const storedTier = storedPricing?.finalTier;
                        const tier =
                            storedTier && ['Baseline', 'Priority', 'Complex', 'Critical'].includes(storedTier)
                                ? storedTier
                                : 'Kit';
                        if (dyn.finalMRP > 0) {
                            kitPayment = { amount: Math.round(dyn.finalMRP * 100) / 100, tier, currency: 'INR' };
                        }
                    }
                }
            }
        } catch (e) {
            console.error('[dashboard] kit pricing:', e);
        }

        // After the first kit every month is the same flat price for the core kit, with no add-ons.
        const flatMonthly = (await countPaidKitOrders(session.userId)) >= 1;
        if (flatMonthly) {
            if (ipdStack) ipdStack = { mandatory: ipdStack.mandatory, optional: [] };
            mandatoryBasePrice = MONTHLY_KIT_PRICE_INR;
            optionalAddonsTotal = null;
            kitPayment = { amount: MONTHLY_KIT_PRICE_INR, tier: kitPayment.tier, currency: 'INR' };
        }

        const quizSubmitted = user.healthReports.length > 0;
        const secondaryQuizCompleted = true; // secondary questionnaire removed from user flow

        return NextResponse.json({
            // Routing state — lets the client skip the /api/ipd/status round trip
            ipdState: latestIpd?.state ?? null,
            quizSubmitted,
            secondaryQuizCompleted,
            // A newer version still being generated must not lock someone out of a plan already released.
            allowsDashboard: ipdStateAllowsDashboard((pickLatestReleasedIpd(allIpds) ?? latestIpd)?.state),

            userName: user.name,
            phoneNumber: user.phoneNumber,
            bloodTest: {
                status: bloodTestStatus,
                date: bloodTestDate,
                isCompleted:
                    labSubmissionLocked ||
                    bloodTestStatus === 'uploaded' ||
                    bloodTestStatus === 'analyzed' ||
                    bloodTestStatus === 'completed',
            },
            bloodLab: bloodLab,
            secondaryQuiz: {
                progress: 100,
                isCompleted: true,
            },
            consultation: {
                id: consultationId,
                status: consultationUiStatus,
                canBook: canBookConsultation,
                preferredDate: consultationPreferredDate,
                createdAt: consultationCreatedAt,
                pendingMessage:
                    'Someone from our team will reach out to you soon.',
                isBooked: Boolean(pendingConsultation),
            },
            report: reportData,
            hasUserReport,
            ipdStack,
            paidKitStack,
            email: user.email,
            checkoutAddressPrefill,
            mandatoryBasePrice,
            optionalAddonsTotal,
            foundersDiscount: latestApprovedIpd?.foundersDiscount ?? false,
            quizResponses: quizResponsesMap,
            secondaryResponses,
            orders,
            hasPrimaryReport: user.healthReports.length > 0,
            day1StartDate: user.day1StartDate,
            whatsappRemindersEnabled: user.whatsappRemindersEnabled ?? true,
            kitPayment,
            flatMonthlyPrice: flatMonthly ? MONTHLY_KIT_PRICE_INR : null,
            // The first kit is already paid for by the package, so what the dashboard asks for
            // at plan release is a confirmation and an address, not money.
            kitConfirmation: await getKitConfirmationState(session.userId),
            // The monthly check-in that rebuilds the next kit: locked, open, sent, or its plan released.
            recalibration: await getRecalibrationState(session.userId),
            // Where the package flow has got to. Anyone inside it does their blood work on the
            // thank-you page, not the old funnel.
            bloodStep: await getPlanBloodStep(session.userId),
            hasCompletedQuizPart1: Boolean(user.hasCompletedQuizPart1),
            hasCompletedQuizPart2: Boolean(user.hasCompletedQuizPart2),
        });

    } catch (error) {
        console.error('Error serving dashboard data:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
