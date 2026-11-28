import { jest } from '@jest/globals';
import multer from 'multer';
import { ApiError } from '../../utils/apiError.js';
import { errorMiddleware } from '../error.middleware.js';

const originalEnv = process.env.NODE_ENV;
afterEach(() => {
  process.env.NODE_ENV = originalEnv;
  jest.restoreAllMocks();
});

function handle(err, nodeEnv = 'production') {
  process.env.NODE_ENV = nodeEnv;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const req = { log: { error: jest.fn() } };
  errorMiddleware(err, req, res, () => {});
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0], log: req.log.error };
}

describe('errorMiddleware', () => {
  it('hides internal details of unexpected errors in production but logs them', () => {
    const { status, body, log } = handle(new Error('connect ECONNREFUSED db.internal:5432'));
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('db.internal');
    expect(body.stack).toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it('keeps business messages', () => {
    expect(handle(new ApiError(409, 'Không đủ tồn kho'))).toMatchObject({ status: 409, body: { message: 'Không đủ tồn kho' } });
    expect(handle(new ApiError(503, 'File storage is not configured')).body.message).toBe('File storage is not configured');
  });

  it('maps upload errors to 400', () => {
    expect(handle(new multer.MulterError('LIMIT_FILE_SIZE'))).toMatchObject({ status: 400 });
    expect(handle(new multer.MulterError('LIMIT_UNEXPECTED_FILE'))).toMatchObject({ status: 400 });
  });

  it('keeps client errors raised by body parsing', () => {
    const err = Object.assign(new SyntaxError('Unexpected token'), { statusCode: 400, expose: true });
    expect(handle(err)).toMatchObject({ status: 400 });
  });

  it('shows details outside production', () => {
    expect(handle(new Error('boom'), 'development').body.message).toBe('boom');
  });
});
