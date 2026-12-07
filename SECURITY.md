# Security Policy

## Architecture Guarantees

- **Encrypted Note Storage**: Private note titles, rich content, drawings, tags, and folder names are encrypted on the server using AES-256-GCM with per-user HKDF-SHA256 derived keys (`HUDSNOTES_ENCRYPTION_KEY`) before persistence.
- **Row Level Security**: Multi-tenant isolation is enforced directly in Postgres via Supabase RLS (`(select auth.uid()) = user_id`) across all user tables.
- **Zero Hardcoded Secrets**: All keys (`HUDSNOTES_SESSION_SECRET`, `HUDSNOTES_ENCRYPTION_KEY`, `NEXT_PUBLIC_SUPABASE_*`) are injected strictly via environment variables.

## Deployment Checklist for Public Forks

1. Generate unique random 64-hex values for `HUDSNOTES_SESSION_SECRET` and `HUDSNOTES_ENCRYPTION_KEY`.
2. Never commit `.env.local` or paste real secrets into `supabase/schema.sql`.
3. Rotate `HUDSNOTES_SESSION_SECRET` immediately if it was ever exposed in a script or screenshot.
4. Keep `HUDSNOTES_ENCRYPTION_KEY` backed up securely; losing it makes previously encrypted notes unrecoverable.

## Reporting a Vulnerability

Please report security issues privately to the repository maintainer instead of opening a public issue.
