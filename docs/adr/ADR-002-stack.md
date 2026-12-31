# ADR-002: Stack

- Status: Accepted (30 December 2026)
- Source: You + Architect
- Replaces / changes: Supabase, Vercel, Supabase Auth removed

## Decision
Next.js + TypeScript, PostgreSQL 16 (native install on the PERSONAL laptop only), Drizzle ORM with hand-written SQL migrations, Zod validation. Tests: Node built-in test runner or Vitest for pure logic; PGlite (in-process Postgres, no install, no server) for database tests on the company laptop if npm packages are allowed; Playwright later.

## Rationale
Postgres gives CHECK constraints, triggers, row locks and SERIALIZABLE for money correctness and matches the real-project future. Native install avoids Docker Desktop licensing at a large company.
