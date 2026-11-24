import { buildCodePrefix, formatDocumentCode } from '../documentCode.js';

describe('documentCode', () => {
  it('uses the business time zone, not the server clock', () => {
    // 2026-11-22 18:30 UTC = 2026-11-23 01:30 tại Việt Nam
    const now = new Date('2026-11-22T18:30:00Z');
    expect(buildCodePrefix('GI', now, 'Asia/Ho_Chi_Minh')).toBe('GI-20261123-');
    expect(buildCodePrefix('GI', now, 'UTC')).toBe('GI-20261122-');
  });

  it('pads the sequence to 4 digits', () => {
    expect(formatDocumentCode('GR-20261122-', 7)).toBe('GR-20261122-0007');
    expect(formatDocumentCode('GR-20261122-', 12345)).toBe('GR-20261122-12345');
  });
});
