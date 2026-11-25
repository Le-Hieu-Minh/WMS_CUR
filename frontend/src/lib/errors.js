export function getErrorMessage(error, fallback = 'Có lỗi xảy ra') {
  if (!error) return '';
  if (error.response) return error.response.data?.message || fallback;
  if (error.request) return 'Không kết nối được máy chủ';
  return fallback;
}
