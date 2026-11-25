import { stockAdjustmentSchema } from '../stockAdjustmentSchema';

describe('stockAdjustmentSchema', () => {
  it('accepts valid payload', () => {
    const result = stockAdjustmentSchema.safeParse({
      warehouseId: 'wh-1',
      adjustDate: '2026-07-26',
      reason: 'Hàng hư hỏng',
      items: [{ productId: 'p1', type: 'DECREASE', quantity: 2 }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts increase with lot and expiry', () => {
    const result = stockAdjustmentSchema.safeParse({
      warehouseId: 'wh-1',
      adjustDate: '2026-07-26',
      reason: 'Bù tồn',
      items: [
        {
          productId: 'p1',
          type: 'INCREASE',
          quantity: 3,
          lotCode: 'LOT-01',
          expiryDate: '2027-06-01',
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('accepts zero quantity only when increasing an existing lot', () => {
    const parse = (item) =>
      stockAdjustmentSchema.safeParse({
        warehouseId: 'wh-1',
        adjustDate: '2026-07-26',
        reason: 'Sửa HSD',
        items: [{ productId: 'p1', quantity: 0, ...item }],
      }).success;
    expect(parse({ type: 'INCREASE', lotCode: 'L1', expiryDate: '2027-06-01' })).toBe(true);
    expect(parse({ type: 'INCREASE' })).toBe(false);
    expect(parse({ type: 'DECREASE', lotCode: 'L1' })).toBe(false);
  });

  it('rejects short reason', () => {
    const result = stockAdjustmentSchema.safeParse({
      warehouseId: 'wh-1',
      adjustDate: '2026-07-26',
      reason: 'ab',
      items: [{ productId: 'p1', type: 'INCREASE', quantity: 1 }],
    });
    expect(result.success).toBe(false);
  });
});
