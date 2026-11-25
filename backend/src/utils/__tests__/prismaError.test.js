import { Prisma } from '@prisma/client';
import { mapPrismaError } from '../prismaError.js';

function makePrismaError(code, meta = {}) {
  return new Prisma.PrismaClientKnownRequestError('Simulated', {
    code,
    clientVersion: '6.5.0',
    meta,
  });
}

describe('mapPrismaError', () => {
  it('returns null for non-Prisma errors', () => {
    expect(mapPrismaError(new Error('generic'))).toBeNull();
  });

  it('maps P2002 to conflict', () => {
    const mapped = mapPrismaError(makePrismaError('P2002', { target: ['email'] }));
    expect(mapped).toEqual({
      statusCode: 409,
      message: 'Giá trị email đã tồn tại',
    });
  });

  it('maps P2003 to bad request', () => {
    const mapped = mapPrismaError(makePrismaError('P2003'));
    expect(mapped).toEqual({
      statusCode: 400,
      message: 'Tham chiếu không hợp lệ',
    });
  });

  it('maps a stock CHECK violation to conflict', () => {
    const error = new Prisma.PrismaClientUnknownRequestError(
      'PostgresError { code: "23514", message: "violates check constraint \\"inventory_lots_quantity_non_negative\\"" }',
      { clientVersion: '6.5.0' }
    );
    expect(mapPrismaError(error)).toMatchObject({ statusCode: 409 });
  });

  it('leaves other unknown database errors unmapped', () => {
    const error = new Prisma.PrismaClientUnknownRequestError('code: "42601" syntax error', { clientVersion: '6.5.0' });
    expect(mapPrismaError(error)).toBeNull();
  });

  it.each([
    ['P2028', 503],
    ['P2034', 409],
  ])('maps %s to %i so the user can retry', (code, statusCode) => {
    expect(mapPrismaError(makePrismaError(code))).toMatchObject({ statusCode });
  });

  it('maps P2025 to not found', () => {
    const mapped = mapPrismaError(makePrismaError('P2025'));
    expect(mapped).toEqual({
      statusCode: 404,
      message: 'Không tìm thấy bản ghi',
    });
  });
});
