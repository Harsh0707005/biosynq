/**
 * Run: npx tsx --test lib/pricing/stackKitQuantity.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SkuEntry } from './skuMasterTypes';
import {
  activeDoseDaysForStackItem,
  kitQuantityMeta,
  stackFrequencyCode,
} from './stackKitQuantity';

const tabletSku: SkuEntry = {
  skuCode: 'TEST-TABLET',
  internalName: 'Test',
  displayName: 'Test',
  subText: '',
  costPerUnit: 1,
  competitionMRPPerUnit: 2,
  costType: 'PER_TABLET',
  defaultDailyUnits: 1,
  pillColor: '',
  pillType: 'Tablet',
};

describe('stack kit quantity cadence', () => {
  it('ships 15 tablets for one tablet every other day over 30 days', () => {
    const result = kitQuantityMeta(
      { dosagePerDay: '1 tablet every other day', durationDays: 30 },
      tabletSku,
    );
    assert.equal(result.qty, 15);
    assert.equal(result.activeDays, 15);
    assert.equal(stackFrequencyCode({ dosagePerDay: '1 tablet every other day' }), 'EOD');
  });

  it('recognizes taxonomy codes and common free-text variants', () => {
    assert.equal(stackFrequencyCode({ frequency: 'E3D' }), 'E3D');
    assert.equal(stackFrequencyCode({ dosage: '1 tablet/twice weekly' }), 'TWICE_WEEKLY');
    assert.equal(stackFrequencyCode({ dosage: '1 tablet alternate days' }), 'EOD');
    assert.equal(stackFrequencyCode({ frequency: '6ON1OFF' }), '6ON1OFF');
  });

  it('calculates sparse monthly schedules', () => {
    assert.equal(kitQuantityMeta({ dosage: '1 tablet', frequency: 'E3D', durationDays: 30 }, tabletSku).qty, 10);
    assert.equal(kitQuantityMeta({ dosage: '1 tablet', frequency: 'WEEKLY', durationDays: 30 }, tabletSku).qty, 4);
    assert.equal(kitQuantityMeta({ dosage: '1 tablet', frequency: 'TWICE_WEEKLY', durationDays: 30 }, tabletSku).qty, 8);
    assert.equal(kitQuantityMeta({ dosage: '1 tablet', frequency: '6ON1OFF', durationDays: 30 }, tabletSku).qty, 26);
  });

  it('handles twice-daily wording without double-counting an explicit per-day total', () => {
    assert.equal(kitQuantityMeta({ dosage: '1 tablet twice daily', durationDays: 30 }, tabletSku).qty, 60);
    assert.equal(
      kitQuantityMeta({ dosagePerDay: '2 tablets/day', frequency: 'TWICE_DAILY', durationDays: 30 }, tabletSku).qty,
      60,
    );
  });

  it('uses explicit sachet days for loading or specific protocols', () => {
    const item = {
      dosage: '1 tablet',
      frequency: 'SPECIFIC',
      durationDays: 30,
      sachet_days: [1, 3, 3, 7, 31],
    };
    assert.equal(activeDoseDaysForStackItem(item), 3);
    assert.equal(kitQuantityMeta(item, tabletSku).qty, 3);
  });
});
