import { redactSensitive, redactString } from './redact.util';

describe('redact.util', () => {
  it('redacts credentials in mysql connection strings', () => {
    const input = 'Failed to connect to mysql://admin:supersecret@db.internal:3306/ecommerce_db';
    expect(redactString(input)).toBe(
      'Failed to connect to mysql://[REDACTED]@db.internal:3306/ecommerce_db',
    );
  });

  it('redacts sensitive object keys recursively', () => {
    const output = redactSensitive({
      service: 'api',
      password: 'secret',
      nested: {
        database_url: 'mysql://u:p@host:3306/db',
        safe: 'ok',
      },
    });
    expect(output).toEqual({
      service: 'api',
      password: '[REDACTED]',
      nested: {
        database_url: '[REDACTED]',
        safe: 'ok',
      },
    });
  });
});
