import { HttpStatus } from '../../utils/apiError.js';
import { errorResponse, successResponse } from '../../utils/apiResponse.js';

/**
 * Readiness: server chỉ "sẵn sàng" khi truy vấn được DB. Docker healthcheck dùng endpoint này,
 * còn /health chỉ cho biết process còn sống.
 */
export function createReadinessHandler(checkDatabase, log) {
  return async (_req, res) => {
    try {
      await checkDatabase();
      return successResponse(res, { status: 'ok', database: 'ok' });
    } catch (error) {
      // Chi tiết lỗi (host, chuỗi kết nối) chỉ ghi log, không trả cho client
      log.warn({ err: error }, 'Readiness check failed');
      return errorResponse(res, 'Database unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  };
}
