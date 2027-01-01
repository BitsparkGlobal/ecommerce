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
