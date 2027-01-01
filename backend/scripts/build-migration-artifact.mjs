import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const backendRoot = process.cwd();
const outDir = resolve(backendRoot, process.env.MIGRATION_ARTIFACT_DIR || 'migration-artifact');
const stagingDir = join(outDir, 'payload');
const commitSha = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(stagingDir, 'prisma', 'migrations'), { recursive: true });

const schemaSrc = join(backendRoot, 'prisma', 'schema.prisma');
const migrationsSrc = join(backendRoot, 'prisma', 'migrations');

cpSync(schemaSrc, join(stagingDir, 'prisma', 'schema.prisma'));
cpSync(join(migrationsSrc, 'migration_lock.toml'), join(stagingDir, 'prisma', 'migrations', 'migration_lock.toml'));

const files = [
  { path: 'prisma/schema.prisma', sha256: sha256(schemaSrc) },
  { path: 'prisma/migrations/migration_lock.toml', sha256: sha256(join(migrationsSrc, 'migration_lock.toml')) },
];

for (const entry of readdirSync(migrationsSrc).sort()) {
  if (entry === 'migration_lock.toml') continue;
  const srcFolder = join(migrationsSrc, entry);
  if (!statSync(srcFolder).isDirectory()) continue;
  const destFolder = join(stagingDir, 'prisma', 'migrations', entry);
  mkdirSync(destFolder, { recursive: true });
  const sqlSrc = join(srcFolder, 'migration.sql');
  cpSync(sqlSrc, join(destFolder, 'migration.sql'));
  files.push({
    path: `prisma/migrations/${entry}/migration.sql`,
    sha256: sha256(sqlSrc),
  });
}

const manifest = {
  version: 1,
  commitSha,
  createdAt: new Date().toISOString(),
  files,
};

writeFileSync(join(stagingDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

const archivePath = join(outDir, 'migrations.tar.gz');
execFileSync('tar', ['-czf', archivePath, '-C', stagingDir, '.'], { stdio: 'inherit' });

const archiveSha = sha256(archivePath);
writeFileSync(join(outDir, 'migrations.tar.gz.sha256'), `${archiveSha}  migrations.tar.gz\n`, 'utf8');

console.log(JSON.stringify({ event: 'migration_artifact_built', commitSha, archiveSha, fileCount: files.length }));
