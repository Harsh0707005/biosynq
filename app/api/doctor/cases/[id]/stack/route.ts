import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { Prisma } from '@prisma/client';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';
import { assertDoctorCanAccessIpd } from '@/lib/ipd/adminApproval';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { normalizeDurationWeeks } from '@/lib/stack-generation/stackDuration';

interface StackItem {
    skuCode: string;
    name: string;
    category?: string;
    dosagePerDay?: string;
    durationWeeks?: number;
    reason?: string;
}

// POST /api/doctor/cases/[id]/stack
// body: { mandatory: StackItem[], optional: StackItem[] }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    await ensureSkuMasterLoaded();
    const skuMaster = getSkuMaster();

    const { id } = await params;
    const body = await req.json();
    const { mandatory, optional } = body as { mandatory: StackItem[]; optional: StackItem[] };

    if (!Array.isArray(mandatory) || !Array.isArray(optional)) {
        return NextResponse.json({ error: 'mandatory and optional must be arrays' }, { status: 400 });
    }

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const access = assertDoctorCanAccessIpd(ipd);
    if (!access.ok) {
        return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const oldStack = (ce.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;

    const normItem = (item: StackItem): StackItem => ({
        ...item,
        durationWeeks: normalizeDurationWeeks(item.durationWeeks ?? 4),
    });

    const newStack = enrichStack({
        mandatory: mandatory.map(normItem),
        optional: optional.map(normItem),
    });

    const allSkus = [...newStack.mandatory, ...newStack.optional] as DynamicStackItem[];
    const pricing =
        allSkus.length > 0 ? calculateDynamicPricing(allSkus, skuMaster) : null;

    // Update clinicalEvaluation with new stack
    const updatedCE: Prisma.InputJsonValue = JSON.parse(JSON.stringify({
        ...ce,
        stack: newStack,
    }));

    await prisma.iPD.update({
        where: { id },
        data: {
            clinicalEvaluation: updatedCE,
            ...(pricing ? { pricing: JSON.parse(JSON.stringify(pricing)) as Prisma.InputJsonValue } : {}),
        },
    });

    // Audit log
    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'doctor',
            action: 'stack_edit',
            summary: `Stack updated: ${mandatory.length} mandatory, ${optional.length} optional SKUs`,
            diff: JSON.parse(JSON.stringify({
                oldStack: oldStack ? { mandatory: oldStack.mandatory.length, optional: oldStack.optional.length } : null,
                newStack: { mandatory: mandatory.length, optional: optional.length },
                addedSkus: [...mandatory, ...optional].map(s => s.skuCode),
                pricing: pricing ? { finalMRP: pricing.finalMRP, grossMargin: pricing.grossMargin } : null,
            })) as Prisma.InputJsonValue,
        },
    });

    return NextResponse.json({
        success: true,
        stack: newStack,
        pricing: pricing ? {
            finalMRP: pricing.finalMRP,
            grossMargin: pricing.grossMargin,
            pricingLogic: pricing.pricingLogic,
            warnings: pricing.warnings,
        } : null,
    });
}
