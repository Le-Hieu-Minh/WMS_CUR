const startsWith = (bytes) => (buffer) => buffer.subarray(0, bytes.length).equals(Buffer.from(bytes));

const SIGNATURES = {
  'image/jpeg': startsWith([0xff, 0xd8, 0xff]),
  'image/png': startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/webp': (buffer) =>
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP',
  'application/pdf': startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]),
  // xlsx là file zip
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': startsWith([0x50, 0x4b, 0x03, 0x04]),
};

/** Nội dung file có đúng loại mà client khai không. Loại không có trong danh sách coi như không hợp lệ. */
export function matchesDeclaredType(buffer, mimeType) {
  return SIGNATURES[mimeType]?.(buffer) ?? false;
}
