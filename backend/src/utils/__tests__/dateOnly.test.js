import { addDays, monthStart, startOfBusinessDay, toDateOnly, todayDateOnly } from '../dateOnly.js';

const VN = 'Asia/Ho_Chi_Minh';
const iso = (date) => date.toISOString();

describe('toDateOnly', () => {
  it('keeps the calendar day of a YYYY-MM-DD string as UTC midnight', () => {
    expect(iso(toDateOnly('2027-02-28', VN))).toBe('2027-02-28T00:00:00.000Z');
  });

  it('is idempotent, so saving a value read from a DATE column never shifts it', () => {
    let value = toDateOnly('2027-02-28', VN);
    for (let i = 0; i < 5; i += 1) value = toDateOnly(value, VN);
    expect(iso(value)).toBe('2027-02-28T00:00:00.000Z');
  });

  it('accepts the JSON form of a DATE column in any business timezone', () => {
    expect(iso(toDateOnly('2027-02-28T00:00:00.000Z', VN))).toBe('2027-02-28T00:00:00.000Z');
    expect(iso(toDateOnly('2027-02-28T00:00:00.000Z', 'America/New_York'))).toBe('2027-02-28T00:00:00.000Z');
  });

  it('uses the business timezone for real instants', () => {
    expect(iso(toDateOnly('2027-02-27T17:30:00.000Z', VN))).toBe('2027-02-28T00:00:00.000Z');
    expect(iso(toDateOnly('2027-02-28T00:00:00+07:00', VN))).toBe('2027-02-28T00:00:00.000Z');
  });

  it.each([null, undefined, '', 'abc', '2027-02-30', '2027-13-01', new Date('x')])('returns null for %p', (value) => {
    expect(toDateOnly(value, VN)).toBeNull();
  });
});

describe('business day helpers', () => {
  it('switches day at midnight Vietnam time, not at midnight UTC', () => {
    expect(iso(todayDateOnly(new Date('2026-11-23T16:59:59Z'), VN))).toBe('2026-11-23T00:00:00.000Z');
    expect(iso(todayDateOnly(new Date('2026-11-23T17:00:00Z'), VN))).toBe('2026-11-24T00:00:00.000Z');
  });

  it('adds days across month and year ends', () => {
    expect(iso(addDays(new Date('2026-12-31T00:00:00Z'), 1))).toBe('2027-01-01T00:00:00.000Z');
  });

  it('finds the instant a business day starts', () => {
    expect(iso(startOfBusinessDay(new Date('2026-11-24T00:00:00Z'), VN))).toBe('2026-11-23T17:00:00.000Z');
  });

  it('computes month starts across years', () => {
    const today = new Date('2026-02-15T00:00:00Z');
    expect(iso(monthStart(today))).toBe('2026-02-01T00:00:00.000Z');
    expect(iso(monthStart(today, -11))).toBe('2025-03-01T00:00:00.000Z');
  });
});
