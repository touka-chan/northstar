# Backup and restore (BL-015)

The production database is Supabase Postgres on the free plan, which has **no automatic backups**. The scripts in `apps/api/scripts` take a consistent on-demand backup and restore it.

**A backup contains personal data and password hashes.** Store it encrypted and off the machine - never in git and never unencrypted in OneDrive or another synced folder.

## When to take a backup

- Before every `prisma migrate deploy` (production or staging).
- Before every `scripts/rotate-passwords.ts` run.
- Weekly, as the baseline.

## Commands (PowerShell, from `apps/api`)

Set the connection string only for the current session and remove it afterwards. Placeholders only - never paste real values into a shell history or a document.

```powershell
cd C:\dev\northstar-erp\apps\api
$env:DATABASE_URL = "<Supabase session pooler connection string>"

# Plain backup (writes to the git-ignored .backups/)
npm run backup -- --confirm

# Encrypted backup (AES-256-GCM, scrypt key from the passphrase)
$env:BACKUP_PASSPHRASE = "<long passphrase>"
npm run backup -- --confirm --encrypt

# Verify a file (checksum + manifest, no database connection)
npm run backup:verify -- .backups/northstar-YYYYMMDD-HHMMSS.ndjson

# Restore into an empty database
npm run restore -- --confirm --file .backups/northstar-YYYYMMDD-HHMMSS.ndjson

# Replace an existing database (prints host and database name, asks for the name)
npm run restore -- --confirm --file .backups/<file> --wipe --confirm-database-name <database name>

Remove-Item Env:DATABASE_URL
Remove-Item Env:BACKUP_PASSPHRASE
```

`--file` is required for restore. `--encrypt` needs `BACKUP_PASSPHRASE`; restoring or verifying an encrypted file needs it too. `--confirm-database-name` is the non-interactive form of the wipe confirmation (used by tests).

## Where to store backups

- Encrypted, off the machine (an external drive or an encrypted archive), with the passphrase stored separately from the file.
- Never in the repository, never in a synced folder unencrypted, never attached to a chat or ticket.

## How often to test a restore

Monthly and after every schema change. Restore into a scratch Supabase project or a local database - **never restore a test over production**. The e2e suite already proves the round-trip against the embedded PostgreSQL on every run.

## What the backup does not cover

- Supabase Auth users, storage buckets and anything outside the `public` schema.
- Secrets and configuration on Render and Cloudflare (`JWT_SECRET`, `PROXY_SHARED_SECRET`, `CORS_ORIGIN`, Worker variables) - keep them in a password manager and re-create them by hand.
- The `.secrets/` files and any rotated passwords - they are local only.

## Disaster recovery checklist

1. Stop the API (or put it in maintenance) so nothing writes while you restore.
2. Get the latest verified backup and its passphrase; run `npm run backup:verify -- <file>`.
3. Create or clear the target database; confirm `DATABASE_URL` points at it.
4. `npm run restore -- --confirm --file <file>` (add `--wipe --confirm-database-name <name>` only when replacing data).
5. Re-deploy the matching API version (the restore requires the same latest migration as the backup).
6. Re-create Render and Cloudflare environment variables and secrets by hand.
7. Sign in and check a stock balance, a purchase order and the audit log.
8. Take a fresh backup immediately after recovery.
