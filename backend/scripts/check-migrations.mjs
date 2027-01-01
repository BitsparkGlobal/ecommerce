import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const migrationsDir = resolve(process.cwd(), 'prisma', 'migrations');
const schemaPath = resolve(process.cwd(), 'prisma', 'schema.prisma');
const baseRef = process.env.MIGRATION_BASE_REF || '';
const allowDestructive = process.env.ALLOW_DESTRUCTIVE_MIGRATION === 'true';

const DESTRUCTIVE_PATTERNS = [
  { name: 'DROP TABLE', regex: /\bDROP\s+TABLE\b/i },
  { name: 'DROP COLUMN', regex: /\bDROP\s+COLUMN\b/i },
  { name: 'TRUNCATE TABLE', regex: /\bTRUNCATE\s+(TABLE\s+)?/i },
  { name: 'DELETE FROM', regex: /\bDELETE\s+FROM\b/i },
  { name: 'RENAME COLUMN', regex: /\bRENAME\s+COLUMN\b/i },
  { name: 'CHANGE COLUMN', regex: /\bCHANGE\s+(COLUMN\s+)?/i },
];

const DISRUPTIVE_PATTERNS = [
  { name: 'MODIFY COLUMN', regex: /\bMODIFY\s+(COLUMN\s+)?/i },
  { name: 'ADD UNIQUE INDEX', regex: /\bADD\s+UNIQUE\b/i },
];

function fail(message) {
  console.error(`MIGRATION_POLICY_ERROR: ${message}`);
  process.exit(1);
}

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function stripSqlComments(sql) {
  return sql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

if (!existsSync(schemaPath)) {
  fail('prisma/schema.prisma not found');
}
if (!existsSync(migrationsDir)) {
  fail('prisma/migrations directory not found');
}

const lockFile = join(migrationsDir, 'migration_lock.toml');
if (!existsSync(lockFile)) {
  fail('prisma/migrations/migration_lock.toml is missing');
}

const entries = readdirSync(migrationsDir).sort();
const migrationFolders = [];
const seenNames = new Set();

for (const entry of entries) {
  if (entry === 'migration_lock.toml') continue;
  const fullPath = join(migrationsDir, entry);
  if (!statSync(fullPath).isDirectory()) {
    fail(`Unexpected non-directory file in prisma/migrations: ${entry}`);
  }
  if (!/^\d{14}_[a-z0-9_]+$/.test(entry)) {
    fail(`Invalid migration folder name: ${entry} (expected YYYYMMDDHHMMSS_name)`);
  }
  if (seenNames.has(entry)) {
    fail(`Duplicate migration name detected: ${entry}`);
  }
  seenNames.add(entry);

  const sqlPath = join(fullPath, 'migration.sql');
  if (!existsSync(sqlPath)) {
    fail(`Missing migration.sql in ${entry}`);
  }
  migrationFolders.push({ name: entry, sqlPath });
}

if (migrationFolders.length === 0) {
  fail('No migrations found in prisma/migrations');
}

// Check historical migration immutability when baseRef is provided
if (baseRef) {
  try {
    const diffOutput = execFileSync(
      'git',
      ['diff', '--name-status', `${baseRef}...HEAD`, '--', 'backend/prisma/migrations'],
      { encoding: 'utf8', cwd: resolve(process.cwd(), '..') },
    ).trim();

    if (diffOutput) {
      for (const line of diffOutput.split(/\r?\n/)) {
        const [status, filePath] = line.split(/\t/);
        if (status === 'M' || status === 'D' || status?.startsWith('R')) {
          fail(
            `Historical migration modification/deletion is forbidden (${status}): ${filePath}. Create a new forward migration instead.`,
          );
        }
      }
    }
  } catch (error) {
    fail(
      `Unable to compare migrations against ${baseRef}: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
}

// Classify SQL safety for every migration
let highestCategory = 'A';
const findings = [];

for (const migration of migrationFolders) {
  const rawSql = readFileSync(migration.sqlPath, 'utf8');
  const cleanSql = stripSqlComments(rawSql);

  if (cleanSql.trim().length === 0) {
    fail(`Migration ${migration.name}/migration.sql is empty`);
  }

  for (const rule of DESTRUCTIVE_PATTERNS) {
    if (rule.regex.test(cleanSql)) {
      highestCategory = 'C';
      findings.push({ migration: migration.name, category: 'C', rule: rule.name });
    }
  }

  for (const rule of DISRUPTIVE_PATTERNS) {
    if (rule.regex.test(cleanSql)) {
      if (highestCategory !== 'C') highestCategory = 'B';
      findings.push({ migration: migration.name, category: 'B', rule: rule.name });
    }
  }
}

const manifest = {
  migrations: migrationFolders.map((m) => ({
    name: m.name,
    sha256: sha256(m.sqlPath),
  })),
  schemaSha256: sha256(schemaPath),
  highestCategory,
  findings,
};

console.log(JSON.stringify(manifest, null, 2));

if (highestCategory === 'C' && !allowDestructive) {
  fail(
    'Category C (destructive) SQL detected. Explicit database-owner review and authorization are required.',
  );
}

console.log(`MIGRATION_POLICY_OK: ${migrationFolders.length} migration(s), category=${highestCategory}`);
