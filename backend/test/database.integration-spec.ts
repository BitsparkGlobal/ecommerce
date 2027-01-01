import { randomUUID } from 'node:crypto';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';

const databaseUrl = process.env.DATABASE_URL;
const describeWithDb = databaseUrl ? describe : describe.skip;

describeWithDb('Database integration (CRUD & transactions)', () => {
  let prisma: PrismaClient;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const parsed = new URL(databaseUrl!);
    const adapter = new PrismaMariaDb({
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 3306,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.replace(/^\/+/, '')),
      connectionLimit: 3,
    });
    prisma = new PrismaClient({ adapter });
    await prisma.$connect();
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.infrastructureCheck.deleteMany({
        where: { verificationId: { in: createdIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('executes create, read, update, and delete on InfrastructureCheck', async () => {
    const verificationId = `test-crud-${randomUUID()}`;
    createdIds.push(verificationId);

    const created = await prisma.infrastructureCheck.create({
      data: { verificationId, status: 'pending' },
    });
    expect(created.id).toBeGreaterThan(0);

    const found = await prisma.infrastructureCheck.findUnique({
      where: { verificationId },
    });
    expect(found?.status).toBe('pending');

    const updated = await prisma.infrastructureCheck.update({
      where: { verificationId },
      data: { status: 'ok' },
    });
    expect(updated.status).toBe('ok');

    await prisma.infrastructureCheck.delete({ where: { verificationId } });
    const afterDelete = await prisma.infrastructureCheck.findUnique({
      where: { verificationId },
    });
    expect(afterDelete).toBeNull();
  });

  it('enforces unique constraint on verificationId', async () => {
    const verificationId = `test-unique-${randomUUID()}`;
    createdIds.push(verificationId);

    await prisma.infrastructureCheck.create({ data: { verificationId } });
    await expect(prisma.infrastructureCheck.create({ data: { verificationId } })).rejects.toThrow();
  });

  it('commits and rolls back transactions accurately', async () => {
    const committedId = `test-tx-commit-${randomUUID()}`;
    const rolledBackId = `test-tx-rollback-${randomUUID()}`;
    createdIds.push(committedId, rolledBackId);

    await prisma.$transaction(async (tx) => {
      await tx.infrastructureCheck.create({ data: { verificationId: committedId, status: 'ok' } });
    });

    const committed = await prisma.infrastructureCheck.findUnique({
      where: { verificationId: committedId },
    });
    expect(committed).not.toBeNull();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.infrastructureCheck.create({
          data: { verificationId: rolledBackId, status: 'pending' },
        });
        throw new Error('Intentional rollback');
      }),
    ).rejects.toThrow('Intentional rollback');

    const rolledBack = await prisma.infrastructureCheck.findUnique({
      where: { verificationId: rolledBackId },
    });
    expect(rolledBack).toBeNull();
  });

  it('preserves UTF-8 Unicode characters and UTC timestamps', async () => {
    const unicodeId = `test-unicode-${randomUUID()}-éüñ`;
    createdIds.push(unicodeId);

    const created = await prisma.infrastructureCheck.create({
      data: { verificationId: unicodeId, status: 'ok' },
    });

    const found = await prisma.infrastructureCheck.findUnique({
      where: { verificationId: unicodeId },
    });

    expect(found?.verificationId).toBe(unicodeId);
    expect(found?.createdAt instanceof Date).toBe(true);
    expect(found?.createdAt.getTime()).toBe(created.createdAt.getTime());
  });
});
