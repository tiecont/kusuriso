# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-12

### Added

- **Layered Express 5 + Pug SSR Architecture:** Organized `src/` into `config/`, `routes/`, `controllers/`, `services/`, `repositories/`, `models/`, `validators/`, `mappers/`, `middlewares/`, `helpers/`, `database/`, and `scripts/`.
- **Public Search & JSON API:** Server-rendered Vietnamese medicine catalog (`/`, `/thuoc/:slug`) and paginated JSON endpoints (`/api/v1/medicines`, `/api/v1/medicines/by-slug`, `/api/v1/medicines/:slug`) alongside backward-compatible `/api/medicines` aliases.
- **Versioned SQL Migrations & Vietnamese Search Indexing:** Transactional SQL migration runner (`database/migrations/001`..`004`) with `unaccent` and `pg_trgm` GIN indexes for diacritic-insensitive search across medicine names, generic names, and brand names.
- **Separated Demo Seed:** Moved demo records into `database/seeds/demo-medicines.json` (`is_demo = true`) invoked explicitly via `npm run db:seed`, blocked when `NODE_ENV=production`.
- **Health & Readiness Probes:** Added `GET /health/live` (`/healthz`) for liveness and `GET /health/ready` (`/readyz`) checking PostgreSQL and MinIO/S3 bucket availability with 2000ms timeouts.
- **Observability & Graceful Shutdown:** Structured JSON logging via Pino with secret redaction, `X-Request-Id` propagation, SSR vs JSON error formatting, and `SIGINT`/`SIGTERM` HTTP + PostgreSQL pool draining.
- **Production Packaging & Operations Runbook:** Multi-stage non-root Alpine `Dockerfile` with native Node `fetch` `HEALTHCHECK`, repository hygiene verification script (`scripts/verify-repo-hygiene.sh`), and `docs/runbooks/deployment.md`.
- **Automated Test Suite & CI Gates:** Unit tests (Vitest), PostgreSQL integration tests (`tests/integration/app.test.ts`), Playwright E2E smoke tests (`tests/e2e/admin.spec.ts`), and GitHub Actions CI covering quality, Docker image build, integration, and E2E checks.

### Security

- **Fail-Fast Configuration Validation:** Zod schema (`src/config/env.ts`) rejecting missing variables, placeholders, weak/development credentials in production, and insecure `COOKIE_SECURE=false` in production.
- **Admin Auth Hardening:** Added `scrypt` password hashing (`ADMIN_PASSWORD_HASH` + `npm run auth:hash-password`), JWT `HttpOnly`/`SameSite=Strict`/`Secure` cookies with `iss`/`aud`/`jti` verification, and logout token revocation.
- **Web, CSRF & Upload Protection:** Added Helmet CSP and security headers, HMAC-signed CSRF protection across all admin SSR and multipart forms, same-origin enforcement (`requireSameOrigin`), tiered rate limiting (`loginLimiter` and `apiLimiter`), and Sharp image validation/re-encoding with randomized UUID object keys.
