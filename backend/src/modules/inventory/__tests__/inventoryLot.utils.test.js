import { getExpiryStatus, isLotExpired, parseExpiryDate } from '../inventoryLot.utils.js';

// 00:30 ngày 24/11/2026 giờ Việt Nam (vẫn là 23/11 theo UTC)
const JUST_AFTER_MIDNIGHT_VN = new Date('2026-11-23T17:30:00Z');

describe('parseExpiryDate', () => {
  it('does not shift the day when applied repeatedly', () => {
    const once = parseExpiryDate('2027-02-28');
    const twice = parseExpiryDate(once);
    expect(once.toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(twice.toISOString()).toBe('2027-02-28T00:00:00.000Z');
  });
});

describe('isLotExpired', () => {
  it('treats the expiry day itself as still valid', () => {
    expect(isLotExpired('2026-11-24', JUST_AFTER_MIDNIGHT_VN)).toBe(false);
  });

  it('expires right after the business day ends', () => {
    expect(isLotExpired('2026-11-23', JUST_AFTER_MIDNIGHT_VN)).toBe(true);
  });

  it('never expires without a date', () => {
    expect(isLotExpired(null)).toBe(false);
  });
});

describe('getExpiryStatus', () => {
  it.each([
    ['2026-11-23', 'EXPIRED'],
    ['2026-11-24', 'NEAR_EXPIRY'],
    ['2026-12-04', 'NEAR_EXPIRY'],
    ['2026-12-05', 'OK'],
    [null, 'OK'],
  ])('%s with a 10-day alert is %s', (date, expected) => {
    expect(getExpiryStatus(date && new Date(date), 10, JUST_AFTER_MIDNIGHT_VN)).toBe(expected);
  });
});
