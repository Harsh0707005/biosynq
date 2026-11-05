import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';
import { assertDoctorCanAccessIpd } from '@/lib/ipd/adminApproval';
import { applyDoctorStackOverrides } from '@/lib/doctor/applyDoctorStackOverrides';
import type { DoctorReportDraft } from '@/lib/doctor/doctorReportDraft';
import {
    calculateDynamicPricing,
    type DynamicStackItem,
} from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';

/** Clone JSON for Prisma Json fields — avoids non-plain values / arrays breaking updates */
function cloneClinicalEvalJson(raw: unknown): Record<string, unknown> {
    if (raw == null) return {};
    if (typeof raw !== 'object' || Array.isArray(raw)) return {};
    try {
        return JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
    } catch {
        return {};
    }
}

// POST /api/doctor/cases/[id]/review
// body: { action: 'approve' | 'note' | 'hold', note?: string }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const doctor = await getAuthenticatedDoctor();
        if (!doctor) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        await ensureSkuMasterLoaded();
        const skuMaster = getSkuMaster();

        const { id } = await params;
        const body = await req.json();
        const { action, note, overrides: overridesFromBody } = body as {
            action: 'approve' | 'note' | 'hold';
            note?: string;
            overrides?: Partial<DoctorReportDraft>;
        };

        if (!action || !['approve', 'note', 'hold'].includes(action)) {
            return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
        }

        const ipd = await prisma.iPD.findUnique({ where: { id } });
        if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

        const access = assertDoctorCanAccessIpd(ipd);
        if (!access.ok) {
            return NextResponse.json({ error: access.error }, { status: access.status });
        }

        const base = cloneClinicalEvalJson(ipd.clinicalEvaluation);

        if (ipd.state === 'ESCALATION_PENDING' && (action === 'approve' || action === 'hold')) {
            return NextResponse.json(
                { error: 'Escalation is pending admin action. Regenerate IPD before doctor decision.' },
                { status: 409 },
            );
        }

        if (action === 'approve') {
            const trimmed = typeof note === 'string' ? note.trim() : '';
            const doctorNote =
                trimmed.length > 0
                    ? trimmed
                    : typeof base.doctorNote === 'string'
                      ? base.doctorNote
                      : base.doctorNote != null
                        ? String(base.doctorNote)
                        : null;

            const overrides = (overridesFromBody ??
                base.doctorReportOverrides) as Partial<DoctorReportDraft> | null;
            const oldStack = (base.stack ?? null) as {
                mandatory?: unknown[];
                optional?: unknown[];
            } | null;
            const { stack: appliedStack, changed: stackChanged } = applyDoctorStackOverrides(
                oldStack,
                overrides,
            );

            const allSkus: DynamicStackItem[] = [
                ...appliedStack.mandatory,
                ...appliedStack.optional,
            ];
            const pricing =
                allSkus.length > 0 ? calculateDynamicPricing(allSkus, skuMaster) : null;

            const ipdMeta = (base.ipdMetadata ?? {}) as Record<string, unknown>;
            const clinicalEvaluation: Prisma.InputJsonValue = JSON.parse(
                JSON.stringify({
                    ...base,
                    stack: appliedStack,
                    doctorReportOverrides: overrides ?? base.doctorReportOverrides ?? null,
                    doctorApproved: true,
                    doctorApprovedAt: new Date().toISOString(),
                    doctorApprovedById: doctor.id,
                    doctorApprovedByName: doctor.name,
                    doctorNote,
                    doctorStackAppliedAt: new Date().toISOString(),
                    escalationPending: false,
                    escalationRequestedAt: null,
                    escalationRequestedBy: null,
                    escalationReason: null,
                }),
            );

            const pricingJson = pricing
                ? (JSON.parse(JSON.stringify({ ...pricing, price: pricing.finalMRP })) as Prisma.InputJsonValue)
                : undefined;

            let savedIpdId = id;
            let newVersion: number | undefined;

            if (stackChanged) {
                // Doctor modified the stack — create a new IPD version so admin sees
                // a distinct versioned snapshot of the doctor-approved state.
                const latestVersionRow = await prisma.iPD.findFirst({
                    where: { userId: ipd.userId },
                    orderBy: { version: 'desc' },
                    select: { version: true },
                });
                newVersion = (latestVersionRow?.version ?? 0) + 1;

                // Build a human-readable diff of what the doctor changed.
                const origMandatory = (oldStack?.mandatory ?? []) as Record<string, unknown>[];
                const removedMandatorySkus = (overrides?.removedMandatoryRows ?? [])
                    .map((idx) => {
                        const item = origMandatory[idx];
                        return item
                            ? { skuCode: String(item.skuCode ?? item.sku ?? ''), name: String(item.name ?? item.displayName ?? item.skuCode ?? ''), idx }
                            : null;
                    })
                    .filter(Boolean);

                const addedMandatorySkus = (overrides?.customStackRows ?? [])
                    .filter((r) => r.sku?.trim() || r.name?.trim())
                    .map((r) => ({ skuCode: r.sku, name: r.name, dosage: r.dosage, rationale: r.rationale }));

                const origOptional = (oldStack?.optional ?? []) as Record<string, unknown>[];
                const removedOptionalSkus = (overrides?.removedOptionalRows ?? [])
                    .map((idx) => {
                        const item = origOptional[idx];
                        return item
                            ? { skuCode: String(item.skuCode ?? item.sku ?? ''), name: String(item.name ?? item.displayName ?? item.skuCode ?? ''), idx }
                            : null;
                    })
                    .filter(Boolean);

                const addedOptionalSkus = (overrides?.customBoosterRows ?? [])
                    .filter((r) => r.sku?.trim() || r.name?.trim())
                    .map((r) => ({ skuCode: r.sku, name: r.name, dosage: r.dosage, rationale: r.rationale }));

                // Carry adminApproved forward; embed the change diff for admin visibility.
                const newClinicalEvaluation: Prisma.InputJsonValue = JSON.parse(
                    JSON.stringify({
                        ...(clinicalEvaluation as Record<string, unknown>),
                        ipdMetadata: {
                            ...ipdMeta,
                            doctorApprovedFromIpdId: id,
                            doctorApprovedFromVersion: ipd.version,
                        },
                        doctorChanges: {
                            sourceIpdId: id,
                            sourceVersion: ipd.version,
                            newVersion,
                            approvedAt: new Date().toISOString(),
                            doctorNote,
                            originalMandatoryCount: origMandatory.length,
                            originalOptionalCount: origOptional.length,
                            finalMandatoryCount: appliedStack.mandatory.length,
                            finalOptionalCount: appliedStack.optional.length,
                            removedMandatorySkus,
                            addedMandatorySkus,
                            removedOptionalSkus,
                            addedOptionalSkus,
                        },
                    }),
                );

                const createdIpd = await prisma.iPD.create({
                    data: {
                        userId: ipd.userId,
                        version: newVersion,
                        state: 'DOCTOR_APPROVED',
                        reportType: ipd.reportType,
                        // Both default on the model, so leaving them out quietly moved a Month 2
                        // plan back to cycle 1 and dropped the founders discount.
                        cycleNumber: ipd.cycleNumber,
                        foundersDiscount: ipd.foundersDiscount,
                        questionnaire: (ipd.questionnaire ?? {}) as Prisma.InputJsonValue,
                        secondaryQuestionnaire: (ipd.secondaryQuestionnaire ?? {}) as Prisma.InputJsonValue,
                        clinicalEvaluation: newClinicalEvaluation,
                        bodyScores: ipd.bodyScores as Prisma.InputJsonValue,
                        nutrientPlan: ipd.nutrientPlan as Prisma.InputJsonValue,
                        ...(ipd.labs != null ? { labs: ipd.labs as Prisma.InputJsonValue } : {}),
                        ...(pricingJson != null ? { pricing: pricingJson } : ipd.pricing != null ? { pricing: ipd.pricing as Prisma.InputJsonValue } : {}),
                        ...(ipd.rulebookVersions != null ? { rulebookVersions: ipd.rulebookVersions as Prisma.InputJsonValue } : {}),
                    },
                });

                savedIpdId = createdIpd.id;

                await prisma.iPDChangeLog.create({
                    data: {
                        ipdId: savedIpdId,
                        actor: 'doctor',
                        action: 'approve',
                        summary: `Case approved with ${appliedStack.mandatory.length} mandatory / ${appliedStack.optional.length} optional SKUs — new version v${newVersion} created with doctor stack changes`,
                        diff: JSON.parse(
                            JSON.stringify({
                                doctorId: doctor.id,
                                doctorName: doctor.name,
                                note: trimmed || undefined,
                                stackChanged: true,
                                mandatoryCount: appliedStack.mandatory.length,
                                optionalCount: appliedStack.optional.length,
                                finalMRP: pricing?.finalMRP ?? null,
                                removedMandatoryRows: overrides?.removedMandatoryRows ?? [],
                                customStackCount: overrides?.customStackRows?.length ?? 0,
                                sourceIpdId: id,
                                sourceVersion: ipd.version,
                                newVersion,
                            }),
                        ) as Prisma.InputJsonValue,
                    },
                });
            } else {
                // No stack changes — update in-place as before.
                await prisma.iPD.update({
                    where: { id },
                    data: {
                        state: 'DOCTOR_APPROVED',
                        clinicalEvaluation,
                        ...(pricingJson != null ? { pricing: pricingJson } : {}),
                    },
                });

                await prisma.iPDChangeLog.create({
                    data: {
                        ipdId: id,
                        actor: 'doctor',
                        action: 'approve',
                        summary: `Case approved${trimmed ? ' with note' : ''}`,
                        diff: JSON.parse(
                            JSON.stringify({
                                doctorId: doctor.id,
                                doctorName: doctor.name,
                                note: trimmed || undefined,
                                stackChanged: false,
                                mandatoryCount: appliedStack.mandatory.length,
                                optionalCount: appliedStack.optional.length,
                                finalMRP: pricing?.finalMRP ?? null,
                            }),
                        ) as Prisma.InputJsonValue,
                    },
                });
            }

            // The clinical side is done; an admin still has to release it. Tell ops so that
            // hand-off does not sit waiting for someone to notice it in the panel.
            void (async () => {
                try {
                    const { notifyAdminsStackApprovedByDoctor } = await import(
                        '@/lib/whatsapp/journey/adminMessages'
                    );
                    const [person, order] = await Promise.all([
                        prisma.user.findUnique({
                            where: { id: ipd.userId },
                            select: { name: true, phoneNumber: true, whatsappNumber: true },
                        }),
                        prisma.order.findFirst({
                            where: { userId: ipd.userId, uvOrderId: { not: null } },
                            orderBy: { createdAt: 'desc' },
                            select: { uvOrderId: true },
                        }),
                    ]);
                    await notifyAdminsStackApprovedByDoctor({
                        userId: ipd.userId,
                        patientName: person?.name ?? null,
                        patientPhone: person?.phoneNumber || person?.whatsappNumber || null,
                        uvOrderId: order?.uvOrderId ?? null,
                    });
                } catch (err) {
                    console.error('[doctor/review] stack-approved admin notice failed:', err);
                }
            })();

            return NextResponse.json({
                success: true,
                newState: 'DOCTOR_APPROVED',
                stack: appliedStack,
                pricing: pricing
                    ? {
                          finalMRP: pricing.finalMRP,
                          grossMargin: pricing.grossMargin,
                      }
                    : null,
                ...(stackChanged && newVersion != null
                    ? { newIpdId: savedIpdId, newVersion }
                    : {}),
            });
        }

        if (action === 'hold') {
            const trimmed = typeof note === 'string' ? note.trim() : '';
            const clinicalEvaluation: Prisma.InputJsonValue = {
                ...base,
                doctorApproved: false,
                doctorApprovedAt: null,
                doctorApprovedById: null,
                doctorApprovedByName: null,
                doctorNote: trimmed.length > 0 ? trimmed : (base.doctorNote ?? null),
                escalationPending: true,
                escalationRequestedAt: new Date().toISOString(),
                escalationRequestedBy: 'doctor',
                escalationRequestedById: doctor.id,
                escalationRequestedByName: doctor.name,
                escalationReason: trimmed.length > 0 ? trimmed : 'Doctor requested hold/escalation',
            };

            await prisma.iPD.update({
                where: { id },
                data: {
                    state: 'ESCALATION_PENDING',
                    clinicalEvaluation,
                },
            });

            await prisma.iPDChangeLog.create({
                data: {
                    ipdId: id,
                    actor: 'doctor',
                    action: 'hold',
                    summary: 'Case put on hold and escalated to admin',
                    diff: {
                        doctorId: doctor.id,
                        doctorName: doctor.name,
                        ...(trimmed ? { note: trimmed } : { escalation: true }),
                    },
                },
            });

            return NextResponse.json({ success: true, newState: 'ESCALATION_PENDING' });
        }

        // action === 'note' — save note without changing state
        if (!note || note.trim().length < 10) {
            return NextResponse.json({ error: 'Note must be at least 10 characters' }, { status: 400 });
        }

        const trimmedNote = note.trim();
        const clinicalEvaluation: Prisma.InputJsonValue = {
            ...base,
            doctorNote: trimmedNote,
            doctorNoteAt: new Date().toISOString(),
            doctorNoteById: doctor.id,
            doctorNoteByName: doctor.name,
        };

        await prisma.iPD.update({
            where: { id },
            data: { clinicalEvaluation },
        });

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'doctor',
                action: 'note',
                summary: `Clinical note added (${trimmedNote.length} chars)`,
                diff: { doctorId: doctor.id, doctorName: doctor.name, note: trimmedNote },
            },
        });

        return NextResponse.json({ success: true, newState: ipd.state });
    } catch (e) {
        console.error('POST /api/doctor/cases/[id]/review:', e);
        return NextResponse.json(
            { success: false, error: 'Could not save. Please try again.' },
            { status: 500 },
        );
    }
}
