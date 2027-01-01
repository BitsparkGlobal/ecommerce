import { execFileSync } from 'node:child_process';
import type { NextConfig } from 'next';

function resolveAppRelease(): string {
  const fromEnv =
    process.env.NEXT_PUBLIC_APP_RELEASE || process.env.GITHUB_SHA || process.env.COMMIT_SHA;
  if (fromEnv && /^[a-f0-9]{7,40}$/i.test(fromEnv.trim())) {
    return fromEnv.trim().slice(0, 12).toLowerCase();
  }
  try {
    const sha = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (/^[a-f0-9]{7,40}$/i.test(sha)) {
      return sha.toLowerCase();
    }
  } catch {
    // Hostinger build archives may omit .git metadata.
  }
  return 'unknown';
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_APP_RELEASE: resolveAppRelease(),
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
