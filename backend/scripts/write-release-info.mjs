import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function resolveRelease() {
  const fromEnv =
    process.env.APP_RELEASE ||
    process.env.GITHUB_SHA ||
    process.env.COMMIT_SHA ||
    process.env.GIT_COMMIT;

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

const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));
const distDir = resolve(process.cwd(), 'dist');
mkdirSync(distDir, { recursive: true });

const releaseInfo = {
  version: String(pkg.version ?? '0.0.0'),
  release: resolveRelease(),
  builtAt: new Date().toISOString(),
};

writeFileSync(resolve(distDir, 'release-info.json'), `${JSON.stringify(releaseInfo, null, 2)}\n`);
console.log(JSON.stringify({ event: 'release_info_written', ...releaseInfo }));
