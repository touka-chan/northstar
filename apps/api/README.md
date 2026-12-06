# Northstar ERP — API

NestJS + Prisma + PostgreSQL foundation for the Northstar ERP console
(SRS v2.0, milestone **M2 Foundation**).

## What is implemented

- **Auth** (`/api/auth`): login, logout, me, forgot/reset password.
  - Argon2id password hashing (OWASP parameters).
  - JWT access tokens backed by **revocable sessions** in the database.
  - Login throttling (5 attempts / minute per client).
  - Password reset tokens are hashed at rest, single-use, expire in 30 minutes, and revoke all sessions on use.
- **RBAC**: `PermissionsGuard` enforces `@RequirePermissions(...)` against the permissions of the user's roles. Permissions are reloaded per request, so role changes apply immediately.
- **Branch scope**: `BranchScopeService` limits records by `user_branch_access` (SRS §4.1, BR-015).
- **Organization** (`/api/company`, `/api/branches`, `/api/warehouses`): scope-aware reads.
- **Users & roles** (`/api/users`, `/api/roles`, `PATCH /api/users/:id/roles`): guarded by `user.manage`; self role changes are blocked.
- **Audit log** (`GET /api/audit-logs`): guarded by `audit_log.read`, branch scoped, paginated. Sign-in, sign-out, password reset and role changes are recorded.
- **Health** (`GET /api/health`): public, checks the database.

## Prerequisites

- Node.js 20+
- PostgreSQL 16 (Docker is easiest: `docker compose up -d`)

## Setup

```bash
cd apps/api
npm install
copy .env.example .env      # Windows; use cp on Unix
docker compose up -d       # PostgreSQL on localhost:5432
npx prisma migrate dev     # applies prisma/migrations
npm run db:seed            # demo data
npm run dev                # http://localhost:3001/api
```

The seed creates the Northstar company, 3 branches, 3 warehouses, 31
permissions, 11 roles and 11 user accounts.

**Demo password for every account: `Northstar123!`**
(e.g. `paolo.lim@northstar.ph` = Super Admin, `ana.alvarez@northstar.ph` =
Purchasing Officer, `ben.tan@northstar.ph` = Branch Manager.)

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Build and start the API |
| `npm run build` | Compile to `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run prisma:migrate` | Create/apply migrations |
| `npm run db:seed` | Reset and seed demo data |

## Structure

```
prisma/
  schema.prisma        data model (SRS §9.2 core entities)
  migrations/          committed migration history
  seed.ts              RBAC, branches, users and employees
prisma.config.ts       Prisma 7 config (datasource URL lives here)
src/
  main.ts              bootstrap, helmet, CORS, validation pipe
  app.module.ts        global guards: throttler → JWT → permissions
  prisma/              PrismaService (pg driver adapter)
  auth/                login/logout, Argon2id, password reset
  common/              AuthUser, decorators, guards, BranchScopeService
  audit/               AuditService + audit log endpoint
  org/                 company/branches/warehouses
  users/               user and role administration
  health/              public health check
```

## Security notes

- The API is the authorization boundary; UI hiding is never relied on.
- Sessions are revoked on logout, password reset and can be revoked on deactivation.
- Secrets come from the environment; nothing is checked in (`.env` is ignored).

## Known limitations (next steps)

- No refresh-token rotation yet (access token + session expiry only).
- No mail provider: password reset tokens are logged to the server console in development.
- No automated test suite yet (the foundation was verified end-to-end against a temporary PostgreSQL during development).
- RBAC and branch-scope constants are currently duplicated in the web app and the seed; a shared package is the next cleanup.
