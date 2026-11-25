import { describe, expect, it } from 'vitest';
import { formatReportCell } from '../formatReportCell';

describe('formatReportCell', () => {
  it('shortens ISO dates only, never product names containing T', () => {
    expect(formatReportCell('2026-11-25T00:00:00.000Z')).toBe('2026-11-25');
    expect(formatReportCell('Sữa tươi TH true MILK 1L')).toBe('Sữa tươi TH true MILK 1L');
  });

  it('keeps zero and blanks empty values', () => {
    expect(formatReportCell(0)).toBe('0');
    expect(formatReportCell(null)).toBe('');
  });
});
