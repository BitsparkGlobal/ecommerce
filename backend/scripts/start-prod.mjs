import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const shouldMigrate = process.env.RUN_MIGRATIONS_ON_START === 'true';
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);

function log(event, extra = {}) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      context: 'StartupRunner',
      event,
      ...extra,
    }),
  );
}

if (shouldMigrate && hasDatabaseUrl) {
  log('migrations_starting');
  const prismaBin = resolve(process.cwd(), 'node_modules', '.bin', 'prisma');
  const command = existsSync(prismaBin) ? prismaBin : 'npx';
  const args = existsSync(prismaBin) ? ['migrate', 'deploy'] : ['prisma', 'migrate', 'deploy'];

  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    log('migrations_failed', { exitCode: result.status ?? 1 });
    process.exit(result.status ?? 1);
  }

  log('migrations_completed');
} else {
  log('migrations_skipped', {
    reason: !shouldMigrate ? 'RUN_MIGRATIONS_ON_START not enabled' : 'DATABASE_URL not configured',
  });
}

await import('../dist/main.js');
