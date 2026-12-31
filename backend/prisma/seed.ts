import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';

async function main() {
  const environment = process.env.NODE_ENV ?? 'development';

  if (environment === 'production') {
    throw new Error('Refusing to run development seed script in production.');
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be configured before running seed.');
  }

  const adapter = new PrismaMariaDb(databaseUrl);
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.infrastructureCheck.upsert({
      where: { verificationId: 'seed-baseline-check' },
      update: { status: 'ok' },
      create: { verificationId: 'seed-baseline-check', status: 'ok' },
    });
    console.info('Seed completed successfully (idempotent infrastructure baseline check).');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error('Seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
