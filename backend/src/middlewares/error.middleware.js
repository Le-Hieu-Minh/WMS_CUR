import multer from 'multer';
import { ApiError, HttpStatus } from '../utils/apiError.js';
import { mapPrismaError } from '../utils/prismaError.js';

const INTERNAL_ERROR_MESSAGE = 'Lỗi hệ thống, vui lòng thử lại sau';

function mapUploadError(err) {
  if (!(err instanceof multer.MulterError)) return null;
  return {
    statusCode: HttpStatus.BAD_REQUEST,
    message: err.code === 'LIMIT_FILE_SIZE' ? 'File quá lớn' : 'File tải lên không hợp lệ',
  };
}

export function errorMiddleware(err, req, res, _next) {
  const known = mapPrismaError(err) || mapUploadError(err);
  const statusCode = known?.statusCode || err.statusCode || HttpStatus.INTERNAL_SERVER_ERROR;
  const unexpected = !known && !err.isOperational && statusCode >= 500;
  const hideDetails = unexpected && process.env.NODE_ENV === 'production';
  const message = hideDetails ? INTERNAL_ERROR_MESSAGE : known?.message || err.message || INTERNAL_ERROR_MESSAGE;

  if (unexpected) {
    req.log?.error({ err }, 'Unhandled error');
  }

  if (process.env.NODE_ENV !== 'production') {
    console.error(err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors: err.errors || null,
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
}

export function notFoundMiddleware(req, _res, next) {
  next(new ApiError(HttpStatus.NOT_FOUND, `Route ${req.originalUrl} not found`));
}
