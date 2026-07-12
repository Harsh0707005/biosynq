import { stackItemsToPickLines, skuPickForm, type OpsStackItem } from '@/lib/ops/skuOpsMeta';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';

export interface OuterBoxIngredientRow {
    title: string;
    formLabel: string;
    ingredients: string;
}

export interface OuterBoxStickerData {
    customerName: string;
    planMonthLabel: string;
    kitId: string;
    ingredients: OuterBoxIngredientRow[];
    additives: string;
    allergenAdvisory: string;
    mrpLabel: string;
    mfgDateLabel: string;
}

const DEFAULT_ADDITIVES =
    'Starch, Dicalcium Phosphate, Polyvinylpyrrolidone K30 (INS 1201), Silicon Dioxide, Purified Talc, Magnesium Stearate (INS 470iii), Magnesium Hydroxide (INS 528), Lactose, HPMC, Gelatin, Glycerin, Mixed Tocopherols, Purified Water, Sodium Benzoate (INS 211), Sodium Metabisulphite (INS 223), Nisin (INS 234)';

/** Parenthetical form label on the outer box sticker (matches print mockup). */
export function outerBoxFormLabel(sku: SkuEntry): string {
    const form = skuPickForm(sku);
    if (form === 'Softgel') return 'Softgel Capsule';
    if (form === 'Sachet' || form === 'Powder') return 'Powder Sachet';
    return form;
}

function ingredientDeclaration(sku: SkuEntry): string {
    const raw = sku.internalName.trim();
    if (!raw) return sku.displayName;

    if (sku.skuCode === 'UV-D3K2-2000IU_50MCG') {
        return 'Vitamin D3 (Cholecalciferol) 2000 IU; Vitamin K2-7 (Menaquinone-7) 50 mcg';
    }
    if (sku.skuCode === 'UV-D3K2-5000IU_100MCG') {
        return 'Vitamin D3 (Cholecalciferol) 5000 IU; Vitamin K2-7 (Menaquinone-7) 100 mcg';
    }
    if (sku.skuCode === 'UV-B12-1500MCG') {
        return 'Vitamin B12 (Cyanocobalamin) 1500 mcg';
    }
    if (sku.skuCode === 'UV-OMEGA3-E550_D350') {
        return 'Fish Oil Concentrate — EPA (Eicosapentaenoic Acid) 550 mg; DHA (Docosahexaenoic Acid) 350 mg';
    }
    if (sku.skuCode === 'UV-MG-BIS-200MG') {
        return 'Magnesium Bisglycinate (Elemental Magnesium) 200 mg';
    }
    if (sku.skuCode === 'UV-CUR500_BOS300_HA120') {
        return 'Curcumin C3 Complex 500 mg; BioPerine (Black Pepper Extract) 100 mg; Boswellia Serrata Extract 300 mg; Hyaluronic Acid 120 mg';
    }

    return raw
        .replace(/\s*\+\s*/g, '; ')
        .replace(/\s*-\s*total\s+\d+\s*mg/gi, '')
        .trim();
}

function buildAllergenAdvisory(lines: { sku: SkuEntry; form: string }[]): string {
    const allergens = new Set<string>();

    for (const { sku, form } of lines) {
        const hay = `${sku.skuCode} ${sku.internalName} ${sku.displayName}`.toLowerCase();
        if (
            hay.includes('omega') ||
            hay.includes('fish') ||
            hay.includes('epa') ||
            hay.includes('dha')
        ) {
            allergens.add('Fish');
        }
        if (form === 'Softgel' || hay.includes('gelatin')) {
            allergens.add('Gelatin');
        }
        if (form === 'Tablet' || form === 'Capsule') {
            allergens.add('Lactose');
        }
        if (hay.includes('whey') || hay.includes('milk')) {
            allergens.add('Milk');
        }
        if (hay.includes('soy')) {
            allergens.add('Soy');
        }
    }

    if (allergens.size === 0) {
        return 'No major allergens identified for this kit composition.';
    }

    const parts = [...allergens].sort();
    const fishGelatin =
        parts.includes('Fish') && parts.includes('Gelatin')
            ? 'Fish (Gelatin)'
            : null;
    const rest = parts.filter((p) => p !== 'Fish' && p !== 'Gelatin');

    const listed = fishGelatin ? [fishGelatin, ...rest] : parts;
    return `Contains: ${listed.join(', ')}.`;
}

function formatPlanMonthLabel(planMonth: string, orderDate: Date): string {
    const calendar = orderDate.toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
    });
    return `${planMonth} · ${calendar}`;
}

function formatMfgDateLabel(d: Date): string {
    return d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function formatMrpLabel(mrp: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(mrp);
}

export function buildOuterBoxStickerData(input: {
    customerName: string;
    planMonth: string;
    kitId: string;
    orderDate: Date;
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
    mrp: number;
    mfgDate: Date;
}): OuterBoxStickerData | null {
    const pickLines = stackItemsToPickLines(input.mandatory, input.optional);
    if (pickLines.length === 0) return null;

    const master = getSkuMaster();
    const resolved: { sku: SkuEntry; form: string }[] = [];

    const ingredients: OuterBoxIngredientRow[] = pickLines.map((line) => {
        const sku = master[line.skuCode];
        if (sku) resolved.push({ sku, form: skuPickForm(sku) });
        return {
            title: sku?.displayName ?? line.supplement,
            formLabel: sku ? outerBoxFormLabel(sku) : line.form,
            ingredients: sku ? ingredientDeclaration(sku) : line.supplement,
        };
    });

    return {
        customerName: input.customerName,
        planMonthLabel: formatPlanMonthLabel(input.planMonth, input.orderDate),
        kitId: input.kitId,
        ingredients,
        additives: DEFAULT_ADDITIVES,
        allergenAdvisory: buildAllergenAdvisory(resolved),
        mrpLabel: formatMrpLabel(input.mrp),
        mfgDateLabel: formatMfgDateLabel(input.mfgDate),
    };
}
