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
        DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('rejects localhost and non-HTTPS public origins in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
        FRONTEND_URL: 'http://localhost:3000',
      }),
    ).toThrow(/FRONTEND_URL/);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
        FRONTEND_URL: 'https://ecommerce.bitsparkglobal.com',
        API_URL: 'http://localhost:4000',
      }),
    ).toThrow(/API_URL/);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
        FRONTEND_URL: 'https://ecommerce.bitsparkglobal.com',
        WEBAUTHN_ORIGIN: 'http://localhost:3000',
      }),
    ).toThrow(/WEBAUTHN_ORIGIN/);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
        FRONTEND_URL: 'https://ecommerce.bitsparkglobal.com',
        WEBAUTHN_RP_ID: 'localhost',
      }),
    ).toThrow(/WEBAUTHN_RP_ID/);
  });

  it('rejects placeholder authentication secrets in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
        FRONTEND_URL: 'https://ecommerce.bitsparkglobal.com',
        JWT_ACCESS_SECRET: 'replace-with-64-char-random-secret-for-jwt-access-tokens',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects non-mysql DATABASE_URL schemes', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
      }),
    ).toThrow(/mysql:\/\/ or mariadb:\/\//);
  });

  it('normalizes FRONTEND_URL to origin and allows server-local MariaDB 127.0.0.1 in production', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://ecommerce.bitsparkglobal.com/some/path/',
      API_URL: 'https://ecommercebac.bitsparkglobal.com',
      DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/u344760144_ecommerce_db',
      WEBAUTHN_RP_ID: 'ecommerce.bitsparkglobal.com',
      WEBAUTHN_ORIGIN: 'https://ecommerce.bitsparkglobal.com',
    });
    expect(env.FRONTEND_URL).toBe('https://ecommerce.bitsparkglobal.com');
  });
});
