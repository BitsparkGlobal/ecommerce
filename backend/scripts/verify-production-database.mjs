import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../dist/generated/prisma/client.js';

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    return [key, rest.join('=')];
  }),
);

const mode = args.get('mode') ?? 'full';
const verificationId = args.get('id') ?? '';

if (!verificationId.startsWith('prod-verify-') || verificationId.length < 18) {
  console.error(
    'ERROR: --id must start with "prod-verify-" and be at least 18 characters for safety.',
  );
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('ERROR: DATABASE_URL environment variable is required.');
  process.exit(1);
}

const parsed = new URL(databaseUrl);
const adapter = new PrismaMariaDb({
  host: parsed.hostname,
  port: parsed.port ? Number(parsed.port) : 3306,
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: decodeURIComponent(parsed.pathname.replace(/^\/+/, '')),
  connectionLimit: 2,
  connectTimeout: 10000,
  acquireTimeout: 10000,
});

const prisma = new PrismaClient({ adapter });

function report(step, ok, detail) {
  console.log(JSON.stringify({ step, ok, detail, timestamp: new Date().toISOString() }));
}

try {
  await prisma.$connect();
  report('connect', true, 'Connected to database');

  if (mode === 'create-update' || mode === 'full') {
    const created = await prisma.infrastructureCheck.create({
      data: { verificationId, status: 'pending' },
    });
    report('create', created.id > 0, `Created record id=${created.id}`);

    const read = await prisma.infrastructureCheck.findUnique({ where: { verificationId } });
    if (!read || read.status !== 'pending') {
      throw new Error('Read verification failed after create');
    }
    report('read', true, 'Read verified after create');

    const updated = await prisma.infrastructureCheck.update({
      where: { verificationId },
      data: { status: 'verified' },
    });
    if (updated.status !== 'verified') {
      throw new Error('Update verification failed');
    }
    report('update', true, 'Updated status to verified');
  }

  if (mode === 'verify-persisted' || mode === 'full') {
    const persisted = await prisma.infrastructureCheck.findUnique({ where: { verificationId } });
    if (!persisted || persisted.status !== 'verified') {
      throw new Error('Persisted record not found or status mismatch');
    }
    report('persist_read', true, `Persisted record confirmed id=${persisted.id}`);
  }

  if (mode === 'cleanup' || mode === 'full') {
    await prisma.infrastructureCheck.delete({ where: { verificationId } });
    report('delete', true, 'Deleted temporary verification record');

    const remaining = await prisma.infrastructureCheck.findUnique({ where: { verificationId } });
    if (remaining !== null) {
      throw new Error('Cleanup verification failed: record still exists');
    }
    report('cleanup_confirm', true, 'Confirmed temporary record removed');
  }
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  const sanitized = message.replace(/(mysql|mariadb):\/\/[^@\s]+@/gi, '$1://[REDACTED]@');
  report('error', false, sanitized);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
  report('disconnect', true, 'Prisma Client disconnected cleanly');
}
