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
import { sendPhase3PlanReady } from '@/lib/whatsapp/journey/phase3Messages';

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

            const clinicalEvaluation: Prisma.InputJsonValue = JSON.parse(
                JSON.stringify({
                    ...base,
                    stack: appliedStack,
                    doctorReportOverrides: overrides ?? base.doctorReportOverrides ?? null,
                    doctorApproved: true,
                    doctorApprovedAt: new Date().toISOString(),
                    doctorNote,
                    doctorStackAppliedAt: new Date().toISOString(),
                    escalationPending: false,
                    escalationRequestedAt: null,
                    escalationRequestedBy: null,
                    escalationReason: null,
                }),
            );

            await prisma.iPD.update({
                where: { id },
                data: {
                    state: 'DOCTOR_APPROVED',
                    clinicalEvaluation,
                    ...(pricing
                        ? {
                              pricing: JSON.parse(JSON.stringify({
                                  ...pricing,
                                  price: pricing.finalMRP,
                              })) as Prisma.InputJsonValue,
                          }
                        : {}),
                },
            });

            await prisma.iPDChangeLog.create({
                data: {
                    ipdId: id,
                    actor: 'doctor',
                    action: 'approve',
                    summary: stackChanged
                        ? `Case approved with ${appliedStack.mandatory.length} mandatory / ${appliedStack.optional.length} optional SKUs (doctor stack changes applied)`
                        : `Case approved${trimmed ? ' with note' : ''}`,
                    diff: JSON.parse(
                        JSON.stringify({
                            note: trimmed || undefined,
                            stackChanged,
                            mandatoryCount: appliedStack.mandatory.length,
                            optionalCount: appliedStack.optional.length,
                            finalMRP: pricing?.finalMRP ?? null,
                            removedMandatoryRows: overrides?.removedMandatoryRows ?? [],
                            customStackCount: overrides?.customStackRows?.length ?? 0,
                        }),
                    ) as Prisma.InputJsonValue,
                },
            });

            // WhatsApp Phase 3 hook — fire-and-forget.
            setImmediate(() => {
                sendPhase3PlanReady(ipd.userId).catch(err =>
                    console.error('[doctor/review] phase3 plan_ready hook error:', err)
                );
            });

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
            });
        }

        if (action === 'hold') {
            const trimmed = typeof note === 'string' ? note.trim() : '';
            const clinicalEvaluation: Prisma.InputJsonValue = {
                ...base,
                doctorApproved: false,
                doctorApprovedAt: null,
                doctorNote: trimmed.length > 0 ? trimmed : (base.doctorNote ?? null),
                escalationPending: true,
                escalationRequestedAt: new Date().toISOString(),
                escalationRequestedBy: 'doctor',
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
                    diff: trimmed ? { note: trimmed } : { escalation: true },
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
                diff: { note: trimmedNote },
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
