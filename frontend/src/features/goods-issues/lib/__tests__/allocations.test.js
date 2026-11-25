import { describe, expect, it } from 'vitest';
import { formatAllocations } from '../allocations';

describe('formatAllocations', () => {
  it('lists every issued lot with expiry date and quantity', () => {
    expect(
      formatAllocations([
        { quantity: 3, inventoryLot: { lotCode: 'L1', expiryDate: '2027-01-15T00:00:00.000Z' } },
        { quantity: 2, inventoryLot: { lotCode: 'L2', expiryDate: null } },
      ])
    ).toEqual(['L1 (HSD 2027-01-15): 3', 'L2: 2']);
  });

  it('shows a dash for drafts and products without lots', () => {
    expect(formatAllocations(undefined)).toEqual(['—']);
    expect(formatAllocations([{ quantity: 1, inventoryLot: { lotCode: 'DEFAULT' } }])).toEqual(['—']);
  });
});
