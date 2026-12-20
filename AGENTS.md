# AGENTS.md - Working agreement for coding agents

Northstar ERP monorepo: `apps/api` (NestJS 12 + Prisma 7 + PostgreSQL),
`apps/web` (Next.js 15 + React 19 + Tailwind 4). Read
`docs/PROJECT-OVERVIEW.md` first, then `docs/DEV-SETUP.md`.

## Git workflow

- One branch per concern, from latest `master` (`git checkout master && git pull`).
- **Never commit to `master`. No force push.**
- Prove work in a clean clone before pushing (clone from GitHub, `npm ci` in both
  apps, prisma generate with a dummy `DATABASE_URL`, lint, typecheck, build,
  API e2e and web checks), then delete the clone.
- A human opens the PR and merges after CI is green.

## Never touch production

- Never connect to or change the production database.
- Never deploy the API to Render, and never set Cloudflare or Render secrets.
- Never run migrations against production.
- Production migrations, backups, restores, password rotation and deploys are
  run by the owner, who types the credentials at hidden prompts.

## Secrets and personal data

- Never print or commit secrets, tokens, passwords, connection strings or
  cookie values; do not ask the user to paste them into chat.
- Never commit these: `.env`, `.env.local`, `.dev.vars`, `.secrets/`,
  `.backups/`, `.open-next/`, `.wrangler/`, `.tmp-uitest/`, `test-results/`,
  `playwright-report/`, and any password/passphrase/secret notes
  (`*password*.txt`, `*passphrase*.txt`, `*paraphrase*.txt`, `*secret*.txt`,
  `*.pem`, `*.key`, `*.ndjson`, `rotated-passwords*.csv`).
- The repo is public: write docs as if the whole world reads them.

## Database rules

- Never re-seed production.
- New permissions (or any reference data) need an **idempotent data
  migration**: the seed does not run in production.
- Prisma generate needs a `DATABASE_URL` even without a database:
  `postgresql://ci:ci@localhost:5432/ci`.

## Local environment

- The dev stack runs on ports **3010/3011** - do not restart it.
- Do not run `npm ci` in `apps/web` while its dev server is running (EPERM).
- Ask before adding a dependency.
- Tests use an embedded PostgreSQL (no Docker); the API e2e harness starts its
  own database and API.

## Demo account

- The `Demo Viewer` role is read-only by design: never grant it a write,
  administration, audit, settings or session permission, and never let it
  change its own password.

## Code conventions

- Do not rename existing audit action names - they are a stable contract.
- Keep audit entries of money/stock changes inside the same transaction.
- Mirror API validation in the UI, but treat the API as the security boundary.
- Keep branch scoping in the API (BranchScopeService), not only in the UI.
