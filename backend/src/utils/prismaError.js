import { Prisma } from '@prisma/client';
import { HttpStatus } from './apiError.js';

function formatUniqueViolationMessage(meta) {
  const target = meta?.target;
  if (Array.isArray(target) && target.length > 0) {
    return `Giá trị ${target.join(', ')} đã tồn tại`;
  }
  return 'Dữ liệu đã tồn tại';
}

const STOCK_CHECK_PATTERN = /"23514".*_quantity_non_negative/s;

export function mapPrismaError(err) {
  // Vi phạm CHECK (23514) không có mã Prisma riêng, chỉ nhận ra qua nội dung lỗi của PostgreSQL
  if (err instanceof Prisma.PrismaClientUnknownRequestError && STOCK_CHECK_PATTERN.test(err.message)) {
    return {
      statusCode: HttpStatus.CONFLICT,
      message: 'Không đủ tồn kho (tồn kho không được âm)',
    };
  }

  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) {
    return null;
  }

  switch (err.code) {
    case 'P2002':
      return {
        statusCode: HttpStatus.CONFLICT,
        message: formatUniqueViolationMessage(err.meta),
      };
    case 'P2003':
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Tham chiếu không hợp lệ',
      };
    case 'P2025':
      return {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'Không tìm thấy bản ghi',
      };
    case 'P2028':
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Hệ thống đang bận hoặc phiếu quá nhiều dòng, chưa có thay đổi nào được lưu. Vui lòng thử lại',
      };
    case 'P2034':
      return {
        statusCode: HttpStatus.CONFLICT,
        message: 'Dữ liệu vừa bị thay đổi bởi thao tác khác. Vui lòng thử lại',
      };
    case 'P2014':
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Vi phạm ràng buộc dữ liệu',
      };
    default:
      return null;
  }
}
