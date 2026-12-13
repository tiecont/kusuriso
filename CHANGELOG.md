# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-13

### Added

- **Expanded Clinical Drug Library (24 Monographs, 8 Categories):** Expanded `database/seeds/demo-medicines.json` from 6 to 24 curated Vietnamese clinical monographs across 8 therapeutic categories (`Giảm đau · Hạ sốt`, `Giảm đau · Kháng viêm`, `Kháng sinh kê đơn`, `Tiêu hóa`, `Dị ứng · Hô hấp`, `Tim mạch · Huyết áp`, `Vitamin · Khoáng chất`, `Da liễu · Nội tiết`) with idempotent `is_demo` seed upserts.
- **Editorial Category Artwork System:** Added 8 bespoke medical-editorial SVG covers under `src/public/illustrations/` and `src/helpers/medicine-artwork.ts` resolving uploaded photos first, category illustrations second, and `/medicine-placeholder.svg` as fallback.
- **Global Search Shortcut & Quick Filters:** Added `Cmd+K` / `Ctrl+K` / `/` search focus, popular active-ingredient quick-pick chips, and therapeutic category filter pills on `/`.
- **Side-by-Side Medicine Comparison (`So sánh thuốc`):** Added `+ So sánh` selection on cards and detail pages, a floating comparison dock bar (`1–3` medicines), and an accessible clinical comparison modal fetching `/api/medicines/by-slug`.
- **Upgraded Detail Monograph:** Added sticky desktop Table of Contents rail, "In tờ thông tin" print action with `@media print` stylesheet, "Sao chép hoạt chất" clipboard action, and "Thuốc cùng nhóm điều trị" related medicines via `findRelatedByCategory`.
- **Upgraded Admin Console & Protected CSV Export:** Added KPI summary bar, live Vietnamese diacritic-insensitive table filter, and authenticated `GET /admin/export.csv` with UTF-8 BOM and RFC 4180 + spreadsheet formula-injection protection (`src/helpers/csv.ts`).
- **Clinical Luxury UI & Dark Mode:** Redesigned `src/public/styles.css` with alabaster/slate/medical-teal palette, amber caution and rose warning safety cards, responsive desktop/mobile layout, and persisted `[data-theme="dark"]` mode toggle.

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
