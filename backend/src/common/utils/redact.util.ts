const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|authorization|cookie|credential|database_url|api_?key)/i;

const CONNECTION_STRING_PATTERN = /(mysql|mariadb):\/\/[^@\s]+@/gi;

export function redactString(input: string): string {
  return input.replace(CONNECTION_STRING_PATTERN, '$1://[REDACTED]@');
}

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactString(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }

  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = '[REDACTED]';
      } else {
        output[key] = redactSensitive(entry, depth + 1);
      }
    }
    return output;
  }

  return value;
}
