# Bitspark Global Ecommerce · Developer Deployment Guide

**Edit in Antigravity → commit → push to `development` → wait for automated pipeline → check the live site.**

You only need Git, Antigravity, a browser, and push access to [BitsparkGlobal/ecommerce](https://github.com/BitsparkGlobal/ecommerce). GitHub Actions runs all required checks, builds, and database tests automatically. Hostinger runs the live website and API.

> **Do NOT push directly to `main`.** Every developer pushes to **`development`**. Only after every required CI check passes does the release pipeline promote the exact verified commit to `main` (which Hostinger deploys).

| What you want to see | Where to look |
|---|---|
| Live Next.js website | [ecommerce.bitsparkglobal.com](https://ecommerce.bitsparkglobal.com) |
| Live NestJS API | [API health](https://ecommercebac.bitsparkglobal.com/api/v1/health) |
| Database and schema readiness | [Readiness](https://ecommercebac.bitsparkglobal.com/api/v1/health/ready) |
| Automated release pipeline | [GitHub Actions](https://github.com/BitsparkGlobal/ecommerce/actions) |
| Build and deployment logs | [Hostinger hPanel](https://hpanel.hostinger.com/) → Websites → select the app → Deployments |

## 1. First time only

1. Install [Git for Windows](https://git-scm.com/download/win) and sign in to GitHub with your account.
2. Open PowerShell and clone the repository:

```powershell
Set-Location $HOME
git clone https://github.com/BitsparkGlobal/ecommerce.git
```

3. Open the downloaded `ecommerce` folder in Antigravity (**File → Open Folder**).
4. Open a terminal (**Terminal → New Terminal**) and verify your setup:

```powershell
git remote get-url origin
git switch development
git pull --ff-only origin development
```

The remote must be **`BitsparkGlobal/ecommerce`**. If you see `E_Commerce_Ai`, stop and open the correct folder. Set your Git identity if needed:

```powershell
git config user.name "Your Name"
git config user.email "YOUR_GITHUB_EMAIL"
```

## 2. Daily developer workflow

```powershell
git switch development
git pull --ff-only origin development
```

Write your changes under `frontend/src/` or `backend/src/`, then review, stage, commit, and push to **`development`**:

```powershell
git status
git diff
git add -- <specific-changed-files>
git diff --cached
git commit -m "Describe the completed change"
git push origin development
```

Never include `.env` files, passwords, database exports, or private keys.

## 3. What happens automatically after you push to `development`

The `Release Pipeline` workflow runs in strict order:

1. **Validate source & secrets** — checks structure, lockfiles, matching frontend/backend versions, and confirms no secret files are tracked.
2. **Parallel CI checks** — `Frontend CI` (`next build --webpack`), `Backend CI` (unit, e2e, NestJS build, migration policy), and `Database CI` (`mysql:8.4` and `mariadb:12.3`).
3. **Required Checks Gate (fail-closed)** — if any check fails, times out, is skipped, or is cancelled, **migration and promotion are blocked**.
4. **Production migration** — applies approved pending migrations via the restricted server-side runner (`~/bin/bitspark-migrate-runner`) when admin SSH migration secrets are configured (otherwise prints a notice so the release owner applies migrations safely over SSH).
5. **Promotion to `main`** — fast-forwards the exact verified commit SHA to `main` (never force-pushes).
6. **Hostinger deployment & verification** — Hostinger deploys `main`; `Production Verification` polls live endpoints and verifies the expected release version.

## 4. Database changes (Prisma migrations)

- Never generate migrations against production.
- Create reviewed additive (expand-and-contract) migrations in an isolated dev database.
- Destructive SQL (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE FROM`, etc.) is automatically blocked by `backend/scripts/check-migrations.mjs` unless explicitly authorized by the database owner.
- Never modify or delete previously applied migration files; always add a new forward migration.
- Never run `prisma migrate reset`, `prisma migrate dev`, or `prisma db push --accept-data-loss` on production.

If the restricted CI migration SSH secrets are not yet enabled in GitHub, the release owner applies pending migrations over SSH:

```bash
export PATH="/opt/alt/alt-nodejs24/root/usr/bin:$PATH"
cd ~/domains/ecommercebac.bitsparkglobal.com/hbuilds/last-source
ln -sfn ../current/nodejs/node_modules node_modules && ln -sfn ../config/.env .env
./node_modules/.bin/prisma migrate deploy && ./node_modules/.bin/prisma migrate status
rm -f node_modules .env
```

## 5. Troubleshooting

| Problem | What to do |
|---|---|
| A check fails in GitHub Actions | Open the failed job log, fix the issue on `development`, commit, and push again. Production (`main`) was **not** updated. |
| Teammate pushed first | Commit your work, run `git pull --rebase origin development`, resolve any conflicts, and push again. |
| Live site looks old | Check [Actions](https://github.com/BitsparkGlobal/ecommerce/actions) to confirm `production-promotion` succeeded, then hard-refresh (`Ctrl+F5`). |
| Database change needs approval | Coordinate with the release owner before merging Category B/C migrations. |

## 6. Release administrator notes (one-time setup)

For full end-to-end automated protection and migrations on GitHub:
1. Protect `main` via GitHub Rulesets / Branch Protection (block direct pushes, force-pushes, and deletions; require PRs or automation + CODEOWNERS review on `.github/workflows/`, `backend/prisma/migrations/`, `backend/scripts/`).
2. Create a GitHub Environment named `production` with deployment branch restricted to `development`.
3. Generate a **dedicated** ED25519 migration keypair (never upload personal keys), add its public key to Hostinger `~/.ssh/authorized_keys` prefixed with `command="/home/u344760144/bin/bitspark-migrate-runner",no-pty,no-agent-forwarding,no-port-forwarding,no-X11-forwarding `, and store the private key + verified host key in GitHub Environment secrets `MIGRATION_SSH_KEY` and `MIGRATION_HOST_KEY`.
