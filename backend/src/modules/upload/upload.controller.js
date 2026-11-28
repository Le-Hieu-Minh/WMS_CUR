import { ApiError, HttpStatus } from '../../utils/apiError.js';
import { successResponse } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { uploadFile } from '../../services/upload.service.js';
import { matchesDeclaredType } from '../../utils/fileSignature.js';

const ALLOWED_FOLDERS = new Set(['uploads', 'products', 'avatars']);
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const AVATAR_MAX_SIZE = 2 * 1024 * 1024;

function assertUploadPermission(req, folder) {
  const permissions = req.user?.permissions || [];

  if (folder === 'avatars') {
    return;
  }

  if (
    folder === 'products' &&
    (permissions.includes('product:create') || permissions.includes('product:update'))
  ) {
    return;
  }

  if (
    folder === 'uploads' &&
    (permissions.includes('product:update') || permissions.includes('user:update'))
  ) {
    return;
  }

  throw new ApiError(HttpStatus.FORBIDDEN, 'Insufficient permissions');
}

export const uploadController = {
  upload: asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'File is required');
    }

    const folder = req.query.folder || 'uploads';
    if (!ALLOWED_FOLDERS.has(folder)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Invalid upload folder');
    }

    assertUploadPermission(req, folder);

    if (folder !== 'uploads' && !IMAGE_MIME_TYPES.has(req.file.mimetype)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Ảnh phải là JPEG, PNG hoặc WebP');
    }

    if (!matchesDeclaredType(req.file.buffer, req.file.mimetype)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Nội dung file không đúng định dạng khai báo');
    }

    if (folder === 'avatars' && req.file.size > AVATAR_MAX_SIZE) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Ảnh đại diện phải nhỏ hơn 2MB');
    }

    const result = await uploadFile(req.file, folder);
    successResponse(res, result, 'Upload thành công', HttpStatus.CREATED);
  }),
};
