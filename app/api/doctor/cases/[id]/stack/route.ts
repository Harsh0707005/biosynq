import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { Prisma } from '@prisma/client';

const DOCTOR_PASSWORD = process.env.DOCTOR_PASSWORD || 'uveraa-doctor-2024';
const COOKIE_NAME = 'doctor_session';

function isDoctorAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(DOCTOR_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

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
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isDoctorAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const { mandatory, optional } = body as { mandatory: StackItem[]; optional: StackItem[] };

    if (!Array.isArray(mandatory) || !Array.isArray(optional)) {
        return NextResponse.json({ error: 'mandatory and optional must be arrays' }, { status: 400 });
    }

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const oldStack = (ce.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;

    // Build new stack
    const newStack = { mandatory, optional };

    // Recalculate pricing with new stack
    const allSkus = [...mandatory, ...optional] as DynamicStackItem[];
    const pricing = allSkus.length > 0 ? calculateDynamicPricing(allSkus) : null;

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
