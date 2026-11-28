import { matchesDeclaredType } from '../fileSignature.js';

const hex = (value) => Buffer.from(value, 'hex');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('matchesDeclaredType', () => {
  it.each([
    ['image/jpeg', hex('ffd8ffe000104a46')],
    ['image/png', hex('89504e470d0a1a0a00')],
    ['image/webp', Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ')],
    ['application/pdf', Buffer.from('%PDF-1.7')],
    [XLSX, hex('504b030414000600')],
  ])('recognises %s', (type, buffer) => {
    expect(matchesDeclaredType(buffer, type)).toBe(true);
  });

  it('rejects mismatched, short and unknown content', () => {
    expect(matchesDeclaredType(Buffer.from('<html>'), 'image/png')).toBe(false);
    expect(matchesDeclaredType(hex('ffd8ff'), 'image/png')).toBe(false);
    expect(matchesDeclaredType(Buffer.alloc(0), 'image/jpeg')).toBe(false);
    expect(matchesDeclaredType(Buffer.from('RIFF1234AVI '), 'image/webp')).toBe(false);
    expect(matchesDeclaredType(Buffer.from('<svg/>'), 'image/svg+xml')).toBe(false);
  });
});
