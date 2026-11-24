import { describe, expect, it } from 'vitest';
import { todayISO } from '../date';

describe('todayISO', () => {
  it('uses the business day before 7am in Vietnam', () => {
    expect(todayISO(new Date('2026-11-24T05:00:00+07:00'))).toBe('2026-11-24');
  });

  it('switches at midnight Vietnam time', () => {
    expect(todayISO(new Date('2026-11-24T23:59:59+07:00'))).toBe('2026-11-24');
    expect(todayISO(new Date('2026-11-25T00:00:00+07:00'))).toBe('2026-11-25');
  });
});
