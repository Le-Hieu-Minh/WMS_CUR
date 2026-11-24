import { assertSafeTestDatabase, isSameDatabase, readMainDatabaseUrl } from './helpers/testDatabase.js';

const MAIN = 'postgresql://u:secret@ep-abc-pooler.ap-southeast-1.aws.neon.tech/wms_test?sslmode=require';

describe('test database guard', () => {
  it('accepts a dedicated test database', () => {
    expect(() =>
      assertSafeTestDatabase('postgresql://u:p@localhost:5433/wms_test?schema=public', [MAIN])
    ).not.toThrow();
  });

  it('rejects a missing URL', () => {
    expect(() => assertSafeTestDatabase(undefined)).toThrow('Thiếu TEST_DATABASE_URL');
  });

  it.each(['neondb', 'wms', 'latest', 'contest_db'])('rejects database name "%s"', (name) => {
    expect(() => assertSafeTestDatabase(`postgresql://u:p@localhost/${name}`)).toThrow('phải chứa từ "test"');
  });

  it('rejects the main database even when host is pooled/direct or credentials differ', () => {
    const direct = 'postgresql://other:pw@ep-abc.ap-southeast-1.aws.neon.tech:5432/wms_test?schema=x';
    expect(() => assertSafeTestDatabase(direct, [undefined, MAIN])).toThrow('database chính');
  });

  it('treats localhost and 127.0.0.1 as the same host, but not different ports', () => {
    expect(isSameDatabase('postgresql://localhost/a_test', 'postgresql://127.0.0.1:5432/a_test')).toBe(true);
    expect(isSameDatabase('postgresql://localhost:5433/a_test', 'postgresql://localhost/a_test')).toBe(false);
  });

  it('never leaks the connection string in error messages', () => {
    expect(() => assertSafeTestDatabase('not a url with secret')).toThrow(
      /^\[test-db\] Chuỗi kết nối không hợp lệ$/
    );
  });

  it('does not let tests use the database or external services from .env', () => {
    const main = readMainDatabaseUrl();
    if (main) expect(isSameDatabase(process.env.DATABASE_URL, main)).toBe(false);
    expect(process.env.R2_ACCOUNT_ID).toBe('');
    expect(process.env.TELEGRAM_BOT_TOKEN).toBe('');
  });
});
