import { describe, expect, it } from 'vitest';
import { buildLotOptions, formatLotLabel } from '../lotOptions';

const lot = { lotCode: 'L1', expiryDate: '2026-01-15T00:00:00.000Z', quantity: 6, expiryStatus: 'EXPIRED' };

describe('lot options', () => {
  it('shows expiry date, remaining quantity and expired status', () => {
    expect(formatLotLabel(lot)).toBe('L1 · HSD 2026-01-15 · Tồn 6 · Đã hết hạn');
    expect(formatLotLabel({ lotCode: 'DEFAULT', expiryDate: null, quantity: 2, expiryStatus: 'OK' })).toBe(
      'DEFAULT · Không HSD · Tồn 2'
    );
  });

  it('keeps the selected lot of a draft even when it is out of stock', () => {
    expect(buildLotOptions([lot], 'GONE').map((option) => option.value)).toEqual(['GONE', 'L1']);
    expect(buildLotOptions([lot], 'L1')).toHaveLength(1);
    expect(buildLotOptions([], '')).toEqual([]);
  });
});
