import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface ReleaseInfo {
  release: string;
}

let cachedRelease: string | null = null;

export function getReleaseId(): string {
  if (cachedRelease !== null) {
    return cachedRelease;
  }

  const fromEnv =
    process.env.APP_RELEASE ||
    process.env.GITHUB_SHA ||
    process.env.COMMIT_SHA ||
    process.env.GIT_COMMIT;

  if (fromEnv && /^[a-f0-9]{7,40}$/i.test(fromEnv.trim())) {
    cachedRelease = fromEnv.trim().slice(0, 12).toLowerCase();
    return cachedRelease;
  }

  const candidates = [
    resolve(__dirname, '..', 'release-info.json'),
    resolve(process.cwd(), 'dist', 'release-info.json'),
  ];

  for (const filePath of candidates) {
    if (!existsSync(filePath)) {
      continue;
    }
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<ReleaseInfo>;
      if (typeof parsed.release === 'string' && parsed.release.trim().length > 0) {
        cachedRelease = parsed.release.trim();
        return cachedRelease;
      }
    } catch {
      // Ignore malformed metadata file and fall back below.
    }
  }

  cachedRelease = 'unknown';
  return cachedRelease;
}
