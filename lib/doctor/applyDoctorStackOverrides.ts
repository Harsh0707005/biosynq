import type { DoctorReportDraft } from '@/lib/doctor/doctorReportDraft';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import {
    MAX_STACK_DURATION_DAYS,
    MAX_STACK_DURATION_WEEKS,
    normalizeDurationWeeks,
} from '@/lib/stack-generation/stackDuration';

export type DoctorStackShape = {
    mandatory: DynamicStackItem[];
    optional: DynamicStackItem[];
};

function asDynamicStackItems(items: ReturnType<typeof enrichStack>['mandatory']): DynamicStackItem[] {
    return items as DynamicStackItem[];
}

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}

function str(v: unknown): string {
    if (v == null || v === '') return '';
    return String(v);
}

function parseDurationWeeks(duration: string): number {
    const m = duration.trim().match(/([\d.]+)\s*(day|week|month|wk|mo)/i);
    if (!m) return MAX_STACK_DURATION_WEEKS;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n) || n <= 0) return MAX_STACK_DURATION_WEEKS;
    const unit = m[2].toLowerCase();
    if (unit.startsWith('day')) {
        const days = Math.min(Math.round(n), MAX_STACK_DURATION_DAYS);
        return Math.max(1, Math.ceil(days / 7));
    }
    if (unit.startsWith('week') || unit === 'wk') {
        return Math.min(Math.max(1, Math.round(n)), MAX_STACK_DURATION_WEEKS);
    }
    if (unit.startsWith('month') || unit === 'mo') {
        const days = Math.min(Math.round(n * 30), MAX_STACK_DURATION_DAYS);
        return Math.max(1, Math.ceil(days / 7));
    }
    return MAX_STACK_DURATION_WEEKS;
}

function stackItemFromRaw(raw: unknown): DynamicStackItem | null {
    const o = asObj(raw);
    if (!o) return null;
    const skuCode = str(o.skuCode ?? o.sku).trim();
    const name = str(o.name ?? o.displayName).trim();
    if (!skuCode && !name) return null;
    return {
        skuCode: skuCode || name,
        name: name || skuCode,
        category: str(o.category) || undefined,
        dosagePerDay: str(o.dosagePerDay ?? o.dosage ?? o.dose) || undefined,
        durationWeeks:
            Number(o.durationWeeks) > 0 ? normalizeDurationWeeks(o.durationWeeks) : undefined,
    };
}

function customRowToStackItem(row: DoctorReportDraft['customStackRows'][number]): DynamicStackItem | null {
    const skuCode = row.sku.trim();
    const name = row.name.trim();
    if (!skuCode && !name) return null;
    const frequency = row.frequency.trim();
    return {
        skuCode: skuCode || name,
        name: name || skuCode,
        dosagePerDay: row.dosage.trim() || undefined,
        durationWeeks: parseDurationWeeks(row.duration),
        frequency: frequency || undefined,
        timing: frequency || undefined,
        duration: row.duration.trim() || undefined,
    };
}

/**
 * Apply doctor report overrides (removed mandatory rows + custom added SKUs) onto the IPD stack.
 * Returns a new stack suitable for persistence and pricing recalculation.
 */
export function applyDoctorStackOverrides(
    stack: { mandatory?: unknown[]; optional?: unknown[] } | null | undefined,
    overrides: Partial<DoctorReportDraft> | null | undefined,
): { stack: DoctorStackShape; changed: boolean } {
    const baseMandatory = (stack?.mandatory ?? [])
        .map(stackItemFromRaw)
        .filter((item): item is DynamicStackItem => item != null);
    const baseOptional = (stack?.optional ?? [])
        .map(stackItemFromRaw)
        .filter((item): item is DynamicStackItem => item != null);

    if (!overrides) {
        const enriched = enrichStack({ mandatory: baseMandatory, optional: baseOptional });
        return {
            stack: {
                mandatory: asDynamicStackItems(enriched.mandatory),
                optional: asDynamicStackItems(enriched.optional),
            },
            changed: false,
        };
    }

    const removedMandatorySet = new Set(
        (overrides.removedMandatoryRows ?? [])
            .map((v) => Number(v))
            .filter((v) => Number.isInteger(v) && v >= 0),
    );
    const removedOptionalSet = new Set(
        (overrides.removedOptionalRows ?? [])
            .map((v) => Number(v))
            .filter((v) => Number.isInteger(v) && v >= 0),
    );

    let mandatory = baseMandatory.filter((_, idx) => !removedMandatorySet.has(idx));
    let optional  = baseOptional.filter((_, idx) => !removedOptionalSet.has(idx));

    const mandatoryCodes = new Set(mandatory.map((s) => s.skuCode.toUpperCase()).filter(Boolean));
    const optionalCodes  = new Set(optional.map((s) => s.skuCode.toUpperCase()).filter(Boolean));

    // Doctor-added mandatory rows — if the SKU already exists in optional, move it to mandatory
    for (const row of overrides.customStackRows ?? []) {
        const item = customRowToStackItem(row);
        if (!item) continue;
        const codeKey = item.skuCode.toUpperCase();
        if (codeKey && mandatoryCodes.has(codeKey)) continue;
        if (codeKey && optionalCodes.has(codeKey)) {
            // Promote from optional to mandatory
            optional = optional.filter((s) => s.skuCode.toUpperCase() !== codeKey);
            optionalCodes.delete(codeKey);
        }
        mandatory.push(item);
        if (codeKey) mandatoryCodes.add(codeKey);
    }

    // Doctor-added booster rows — append to optional if not already present anywhere
    for (const row of overrides.customBoosterRows ?? []) {
        const item = customRowToStackItem(row);
        if (!item) continue;
        const codeKey = item.skuCode.toUpperCase();
        if (codeKey && (mandatoryCodes.has(codeKey) || optionalCodes.has(codeKey))) continue;
        optional.push(item);
        if (codeKey) optionalCodes.add(codeKey);
    }

    const changed =
        removedMandatorySet.size > 0 ||
        removedOptionalSet.size > 0 ||
        (overrides.customStackRows ?? []).some((r) => r.sku?.trim() || r.name?.trim()) ||
        (overrides.customBoosterRows ?? []).some((r) => r.sku?.trim() || r.name?.trim());

    const enriched = enrichStack({ mandatory, optional });
    return {
        stack: {
            mandatory: asDynamicStackItems(enriched.mandatory),
            optional: asDynamicStackItems(enriched.optional),
        },
        changed,
    };
}
