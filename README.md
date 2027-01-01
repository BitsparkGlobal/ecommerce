# Bitspark Global AI E-Commerce Platform

Monorepo containing two independently installable, buildable, testable, and deployable Node.js 24 applications:

- `frontend/` — Next.js App Router (`next build --webpack`, TypeScript strict, Tailwind CSS, TanStack Query, Zod)
- `backend/` — NestJS API (TypeScript strict, Prisma 7 with `@prisma/adapter-mariadb`, Helmet, Throttler, Zod)

## Live Production Topology

| Application | Domain | Root Directory | Branch |
|---|---|---|---|
| Frontend | `https://ecommerce.bitsparkglobal.com` | `frontend` | `main` (promoted from `development`) |
| Backend | `https://ecommercebac.bitsparkglobal.com` | `backend` | `main` (promoted from `development`) |

Health endpoints (API base path `/api/v1`):
- `GET /api/v1/health`
- `GET /api/v1/health/live`
- `GET /api/v1/health/ready`
- `GET /api/v1/health/database`

## Repository Structure

```text
ecommerce/
├── .github/                  # Workflows, CODEOWNERS, PR template, Dependabot
├── frontend/                 # Next.js App Router web app (feature-based src/)
│   ├── src/app/              # Routes, layout, error/loading/not-found boundaries
│   ├── src/config/           # Zod-validated public environment config
│   ├── src/features/health/  # Health dashboard component & service
│   ├── src/lib/api/          # Shared fetch API client
│   ├── src/providers/        # React Query provider
│   └── src/styles/           # Global Tailwind CSS styles
├── backend/                  # NestJS modular API
│   ├── prisma/               # Prisma schema, migrations, dev seed script
│   ├── scripts/              # Migration policy/artifact & prod helper scripts
│   └── src/
│       ├── common/           # Filters, interceptors, middleware, redaction util
│       ├── config/           # Zod environment validation schema
│       ├── database/         # PrismaModule, PrismaService, DatabaseHealthService
│       └── modules/health/   # Health endpoints module
├── deployment.md             # Beginner-friendly developer & deployment guide
└── README.md
```

## Available Scripts

- **Frontend (`frontend/`):** `dev`, `build` (`next build --webpack`), `start`, `lint`, `format:check`, `format`, `typecheck`, `test`, `test:e2e`
- **Backend (`backend/`):** `dev`, `build`, `start`, `start:prod`, `lint`, `format:check`, `format`, `typecheck`, `test`, `test:e2e`, `test:integration`, `prisma:generate`, `prisma:validate`, `prisma:migrate:dev`, `prisma:migrate:deploy`, `prisma:migrate:status`, `prisma:seed`

## Environment Variable Names

- **Frontend (`frontend/.env.example`):** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_VERSION`
- **Backend (`backend/.env.example`):** `NODE_ENV`, `PORT`, `APP_VERSION`, `FRONTEND_URL`, `API_URL`, `DATABASE_URL`, `DB_CONNECTION_LIMIT`, `DB_CONNECT_TIMEOUT_MS`, `LOG_LEVEL`, `REQUEST_TIMEOUT_MS`, `THROTTLE_TTL_MS`, `THROTTLE_LIMIT`, `TRUST_PROXY`

## Testing & Verification

- **Frontend:** Node built-in test runner (`tests/*.unit.test.ts`), HTTP smoke E2E (`tests/smoke.e2e.ts`), ESLint, Prettier, strict TypeScript.
- **Backend:** Jest unit tests (`src/**/*.spec.ts`), Supertest E2E (`test/health.e2e-spec.ts`), real MySQL 8.4 & MariaDB 12.3 integration + upgrade-path tests in CI (`test/database.integration-spec.ts`).

## Branch & Release Workflow

See [deployment.md](deployment.md) for the complete beginner-friendly guide.

```powershell
git switch development
git pull --ff-only origin development
# make changes
git add -- <specific-changed-files>
git commit -m "Describe the change"
git push origin development
```

Pushing to `development` triggers `.github/workflows/pipeline.yml`:
1. `validate-source` + `security-checks`
2. Parallel `frontend-ci`, `backend-ci`, and `database-ci` (`mysql:8.4` + `mariadb:12.3`)
3. `required-checks-gate` (fail-closed)
4. `production-migration` (restricted server-side runner `~/bin/bitspark-migrate-runner`)
5. `production-promotion` (fast-forward promotes exact verified commit SHA to `main`)
6. `production-verification` (verifies live URLs, versions, and schema readiness)

## Rollback Strategy

- **Application rollback:** Use `git revert <commit-sha>` on `development` (or restore a previous Hostinger deployment).
- **Database rollback:** Reverting application code does not reverse schema migrations. Use expand-and-contract and forward-fix migrations.
