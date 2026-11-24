import {
  escapeHtml,
  formatCancelled,
  formatConfirmed,
  formatDailyDigest,
  formatLowStock,
} from '../telegram.formatter.js';

describe('telegram.formatter', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml('A & B <C>')).toBe('A &amp; B &lt;C&gt;');
  });

  it('formats a confirmed goods receipt', () => {
    const text = formatConfirmed('goods-receipt', {
      code: 'GR-2026-00012',
      warehouse: { code: 'KHO1', name: 'Kho chính' },
      supplier: { code: 'NCC1', name: 'Công ty A & B' },
      confirmedBy: { fullName: 'Nguyễn A' },
      confirmedAt: '2026-09-13T11:30:00.000Z',
      items: [{ quantity: 100 }, { quantity: 50 }],
    });

    expect(text).toContain('Xác nhận phiếu nhập');
    expect(text).toContain('GR-2026-00012');
    expect(text).toContain('Kho chính (KHO1)');
    expect(text).toContain('Công ty A &amp; B (NCC1)');
    expect(text).toContain('150');
    expect(text).toContain('Nguyễn A');
  });

  it('formats stock take variance and adjustment totals', () => {
    const take = formatConfirmed('stock-take', {
      code: 'ST-1',
      warehouse: { name: 'Kho A' },
      items: [
        { variance: 2 },
        { variance: -1 },
        { variance: 0 },
      ],
    });
    expect(take).toContain('Tổng lệch');
    expect(take).toContain('Lệch: 2');

    const adjust = formatConfirmed('stock-adjustment', {
      code: 'SA-1',
      warehouse: { name: 'Kho A' },
      reason: 'Hư hỏng',
      items: [
        { type: 'INCREASE', quantity: 5 },
        { type: 'DECREASE', quantity: 3 },
      ],
    });
    expect(adjust).toContain('Hư hỏng');
    expect(adjust).toContain('Tăng / Giảm');
  });

  it('formats a cancelled draft and low-stock alert', () => {
    const cancelled = formatCancelled('goods-issue', {
      code: 'GI-9',
      warehouse: { name: 'Kho A' },
      updatedAt: '2026-09-13T11:30:00.000Z',
    });
    expect(cancelled).toContain('Hủy phiếu xuất nháp');
    expect(cancelled).toContain('GI-9');

    const low = formatLowStock(
      [{ product: { code: 'SP01', name: 'Gạo <ST>' }, quantity: 5, minStock: 20 }],
      { name: 'Kho A', code: 'KHO1' }
    );
    expect(low).toContain('Tồn thấp sau xuất');
    expect(low).toContain('Gạo &lt;ST&gt;');
    expect(low).toContain('min');
  });

  it('formats a daily digest with empty low-stock fallback', () => {
    const text = formatDailyDigest({
      date: '13/09/2026',
      summary: {
        totalProducts: 10,
        totalWarehouses: 2,
        totalStockQty: 100,
        totalStockValue: 1000,
        nearExpiryLots: 1,
        expiredLots: 0,
      },
      yesterday: { receipts: 2, issues: 1, stockTakes: 0, adjustments: 1 },
      lowStock: [],
    });

    expect(text).toContain('Báo cáo kho 13/09/2026');
    expect(text).toContain('Nhập 2');
    expect(text).toContain('Không có');
  });
});
