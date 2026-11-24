import { formatMoney, formatNumber, getZonedDayRange, zonedLocalToUtc } from '../telegram.datetime.js';

describe('telegram.datetime', () => {
  it('maps Vietnam midnight to the correct UTC instant', () => {
    const midnight = zonedLocalToUtc(2026, 9, 12, 0, 0, 0, 0, 'Asia/Ho_Chi_Minh');
    expect(midnight.toISOString()).toBe('2026-09-11T17:00:00.000Z');
  });

  it('returns yesterday bounds in Asia/Ho_Chi_Minh', () => {
    const now = new Date('2026-09-13T15:00:00.000Z');
    const { start, end, ymd } = getZonedDayRange('Asia/Ho_Chi_Minh', -1, now);

    expect(ymd).toEqual({ year: 2026, month: 9, day: 12 });
    expect(start.toISOString()).toBe('2026-09-11T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-09-12T16:59:59.999Z');
  });

  it('formats numbers and money in vi-VN', () => {
    expect(formatNumber(1500)).toMatch(/1[. ]500/);
    expect(formatMoney(1234.6)).toContain('đ');
  });
});
