import { resolveFrontendOrigin, validateEnv } from './env.schema';

describe('validateEnv', () => {
  it('applies safe development defaults when optional values are omitted', () => {
    const env = validateEnv({ NODE_ENV: 'development' });
    expect(env.PORT).toBe(4000);
    expect(env.DB_CONNECTION_LIMIT).toBe(5);
    expect(env.LOG_LEVEL).toBe('info');
    expect(resolveFrontendOrigin(env)).toBe('http://localhost:3000');
  });

  it('requires DATABASE_URL and FRONTEND_URL in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db.example.com:3306/ecommerce_db',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('rejects non-mysql DATABASE_URL schemes', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
      }),
    ).toThrow(/mysql:\/\/ or mariadb:\/\//);
  });

  it('normalizes FRONTEND_URL to origin without trailing slash', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://ecommerce.bitsparkglobal.com/some/path/',
      DATABASE_URL: 'mysql://user:pass@db.example.com:3306/ecommerce_db',
    });
    expect(env.FRONTEND_URL).toBe('https://ecommerce.bitsparkglobal.com');
  });
});
