const SECRET_KEYS = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
const PLACEHOLDER = /your|change|secret|example|test|password|minimum|default/i;
const MIN_LENGTH = 32;
const MIN_DISTINCT_CHARS = 10;

/** Trả về danh sách vấn đề của JWT secret (không chứa giá trị secret). Dùng để chặn khởi động production. */
export function findSecretProblems(values) {
  const problems = SECRET_KEYS.filter((key) => {
    const value = values[key] || '';
    return (
      value.length < MIN_LENGTH || PLACEHOLDER.test(value) || new Set(value).size < MIN_DISTINCT_CHARS
    );
  }).map((key) => `${key} quá yếu hoặc là chuỗi mẫu, hãy dùng chuỗi ngẫu nhiên (ví dụ: openssl rand -hex 32)`);

  if (values.JWT_ACCESS_SECRET && values.JWT_ACCESS_SECRET === values.JWT_REFRESH_SECRET) {
    problems.push('JWT_ACCESS_SECRET và JWT_REFRESH_SECRET phải khác nhau');
  }

  return problems;
}
