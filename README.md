# Bitspark Global AI E-Commerce Platform

Monorepo containing two independently installable, buildable, testable, and deployable Node.js 24 applications:

- `frontend/` — Next.js App Router (TypeScript strict, Tailwind CSS, TanStack Query, Zod)
- `backend/` — NestJS API (TypeScript strict, Prisma ORM with MySQL/MariaDB adapter, Helmet, Throttler, Zod)

## Target Production Topology

| Application | Domain | Root Directory | Entry / Output |
|---|---|---|---|
| Frontend | `https://ecommerce.bitsparkglobal.com` | `frontend` | `.next` (`npm start`) |
| Backend | `https://ecommercebac.bitsparkglobal.com` | `backend` | `dist/main.js` (`npm run start:prod`) |

API base path: `/api/v1`

Health endpoints:
- `GET /api/v1/health`
- `GET /api/v1/health/live`
- `GET /api/v1/health/ready`
- `GET /api/v1/health/database`

## Daily Developer Commands

### Backend (`cd backend`)
```bash
npm ci
cp .env.example .env
npm run prisma:validate
npm run prisma:generate
npm run prisma:migrate:dev
npm run dev
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run test:integration
npm run test:e2e
npm run build
```

### Frontend (`cd frontend`)
```bash
npm ci
cp .env.example .env.local
npm run dev
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

## Branching & Deployment Workflow

- Production branch: `main`
- Working branches: `feature/frontend-*`, `feature/backend-*`, `feature/database-*`, `fix/*`, `hotfix/*`
- Open pull requests targeting `main` and wait for `Frontend CI` and `Backend CI` to pass before merging.
- Hostinger deploys `frontend/` and `backend/` independently from `main`.
- Production database migrations must use `npx prisma migrate deploy` (never `migrate reset`, `migrate dev`, or `db push --accept-data-loss`).

## Rollback Strategy

- **Application rollback:** Use `git revert <commit-sha>` and push to `main` (or restore a previous deployment in Hostinger hPanel).
- **Database rollback:** Reverting application code does not automatically reverse schema migrations. Prefer backward-compatible expand-and-contract migrations and forward-fix migrations.
