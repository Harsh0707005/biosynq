/**
 * A user must only be reminded about sachet slots their kit actually contains.
 * Reported case: no empty-stomach supplement, but an 08:00 "empty stomach" reminder.
 */
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { slotsFromSnapshot } from '@/lib/whatsapp/medicineReminders/activeSlots';
import { buildPaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { REMINDER_SLOTS } from '@/lib/whatsapp/medicineReminders/constants';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const item = (name: string, skuCode: string, frequency: string): OpsStackItem =>
    ({ name, skuCode, frequency, dosage: '1' }) as unknown as OpsStackItem;

const snap = (mandatory: OpsStackItem[]) =>
    buildPaidStackSnapshot({ mandatory, optional: [], selectedOptionalSkuCodes: [] });

(async () => {
    await ensureSkuMasterLoaded();

    // The reported kit: nothing taken on an empty stomach.
    const noEmptyStomach = slotsFromSnapshot(
        snap([
            item('Vitamin D3 + K2', 'UV-D3K2-2000IU_50MCG', 'After Breakfast'),
            item('Magnesium Glycinate', 'UV-MG-BIS-200MG', 'Before Bedtime'),
        ])
    );
    t('no empty-stomach item means no EMPTY_STOMACH reminder', !noEmptyStomach.has('EMPTY_STOMACH'),
        [...noEmptyStomach].join(','));
    t('the slots they do have are kept',
        noEmptyStomach.has('WITH_BREAKFAST') && noEmptyStomach.has('BEDTIME'),
        [...noEmptyStomach].join(','));
    t('no dinner item means no dinner reminder', !noEmptyStomach.has('WITH_DINNER'));
    t('no workout item means no workout reminder',
        !noEmptyStomach.has('DURING_WORKOUT') && !noEmptyStomach.has('POST_WORKOUT'));

    // A kit that does include an empty-stomach item still gets it.
    const withIron = slotsFromSnapshot(snap([item('Iron + Folate', 'UV-IRON25_FOL200', 'Empty Stomach')]));
    t('an empty-stomach item does get the reminder', withIron.has('EMPTY_STOMACH'), [...withIron].join(','));
    t('and nothing else', withIron.size === 1, [...withIron].join(','));

    // IPD/ops often write "Before breakfast" for empty-stomach iron — must not collapse into After Breakfast.
    const beforeBreakfast = slotsFromSnapshot(
        snap([
            item('Iron – Blood Support', 'UV-IRON25_FOL200', 'Before breakfast'),
            item('L-Carnitine – Metabolic Support', 'UV-CARNITINE-1000MG', 'Before breakfast'),
            item('Vitamin B12', 'UV-B12-1500MCG', 'With Breakfast'),
        ])
    );
    t('Before breakfast maps to EMPTY_STOMACH', beforeBreakfast.has('EMPTY_STOMACH'), [...beforeBreakfast].join(','));
    t('With Breakfast stays WITH_BREAKFAST', beforeBreakfast.has('WITH_BREAKFAST'), [...beforeBreakfast].join(','));
    t('Before breakfast kit has exactly those two slots', beforeBreakfast.size === 2, [...beforeBreakfast].join(','));

    // Retired slot folds into After Breakfast rather than being dropped.
    const lunch = slotsFromSnapshot(snap([item('Zinc', 'UV-ZINC-20MG', 'With Lunch')]));
    t('legacy lunch timing maps to After Breakfast', lunch.has('WITH_BREAKFAST'), [...lunch].join(','));

    // Every slot the resolver can emit must have a reminder definition, or it silently never fires.
    const known = new Set(REMINDER_SLOTS.map((s) => s.slotId));
    const all = slotsFromSnapshot(
        snap([
            item('Iron', 'UV-IRON25_FOL200', 'Empty Stomach'),
            item('D3', 'UV-D3K2-2000IU_50MCG', 'After Breakfast'),
            item('Intra', 'UV-X1', 'During Workout'),
            item('Whey', 'UV-X2', 'After Workout'),
            item('Zinc', 'UV-ZINC-20MG', 'After Dinner'),
            item('Magnesium', 'UV-MG-BIS-200MG', 'Before Bedtime'),
        ])
    );
    const orphans = [...all].filter((s) => !known.has(s));
    t('every resolvable slot has a reminder definition', orphans.length === 0, orphans.join(','));

    console.log(fail === 0 ? '\nALL REMINDER SLOT TESTS PASS' : `\n${fail} FAILED`);
    process.exit(fail === 0 ? 0 : 1);
})();
