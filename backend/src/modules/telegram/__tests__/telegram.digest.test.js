import { formatDailyDigest } from '../telegram.formatter.js';

describe('telegram.digest format', () => {
  it('includes yesterday document counts and expiry KPIs', () => {
    const text = formatDailyDigest({
      date: '13/09/2026',
      summary: {
        totalProducts: 8,
        totalWarehouses: 1,
        totalStockQty: 40,
        totalStockValue: 200000,
        nearExpiryLots: 3,
        expiredLots: 1,
      },
      yesterday: { receipts: 4, issues: 2, stockTakes: 1, adjustments: 0 },
      lowStock: [
        {
          product: { code: 'SP01', name: 'Gạo' },
          warehouse: { code: 'KHO1' },
          quantity: 2,
          minStock: 10,
        },
      ],
    });

    expect(text).toContain('Xuất 2');
    expect(text).toContain('KK 1');
    expect(text).toContain('Sắp hết 3');
    expect(text).toContain('SP01 — Gạo');
  });
});
