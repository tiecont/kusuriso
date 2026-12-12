# Kusuriso Production Deployment & Operations Runbook

> [!IMPORTANT]
> The current MVP database schema does not yet enforce medical editorial review (`docs/content-workflow.md`). Ensure all clinical content is reviewed and approved before exposing Kusuriso to public users.

## 1. Prerequisites

- **Runtime:** Container runtime supporting Docker / OCI images (built from `Dockerfile` on `node:22-alpine`, running as non-root `node` on port `3000`), or Node.js 22+.
- **PostgreSQL:** PostgreSQL 16+ with `unaccent` and `pg_trgm` extensions available (`004_enable_unaccent_trgm_search_indexes.sql`).
- **Object Storage:** S3-compatible storage (MinIO or managed S3). Note that `compose.yaml` uses `bitnamilegacy/minio` for local development/testing only; use a supported MinIO release or managed S3 in production.
- **TLS / Reverse Proxy:** TLS-terminating reverse proxy (Nginx, Caddy, Traefik, or cloud load balancer) forwarding HTTP traffic to container port `3000` with accurate `Host` and `X-Forwarded-*` headers.

---

## 2. Required Production Environment Variables

Application startup validates all environment variables with Zod (`src/config/env.ts`) and fails fast on missing values, placeholder prefixes (`change-this`, `replace-with`, `your-`, `<`), or known development defaults.

### Core & Security

| Variable              | Required in Prod | Description & Example                                                                                                           |
| :-------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`            | Yes              | Must be `production`. Enables HSTS, CSP `upgrade-insecure-requests`, strict password/credential checks, and disables `db:seed`. |
| `PORT`                | Optional         | Listening port inside container (default `3000`).                                                                               |
| `COOKIE_SECURE`       | Yes              | Must be `true` in production. Enforces `Secure` flag on admin JWT & CSRF cookies and requires `https:` in `Origin` checks.      |
| `JWT_SECRET`          | Yes              | At least 32 random characters (e.g., `openssl rand -hex 32`). Used to sign admin JWTs and CSRF HMAC tokens.                     |
| `ADMIN_USER`          | Yes              | Admin login username (non-placeholder).                                                                                         |
| `ADMIN_PASSWORD_HASH` | Recommended      | `scrypt$<saltHex>$<hashHex>` hash. Takes precedence over `ADMIN_PASSWORD` so no plaintext admin password is stored in env.      |
| `ADMIN_PASSWORD`      | Fallback only    | Only used if `ADMIN_PASSWORD_HASH` is unset; must be at least 12 characters and not `admin123`.                                 |

Generate `ADMIN_PASSWORD_HASH` without leaving the password in shell history:

```sh
npm run build
printf '%s' 'your-strong-admin-password' | npm run auth:hash-password
```

### PostgreSQL

`DATABASE_URL` takes precedence over `PG*` variables.

| Variable       | Required in Prod     | Description & Example                                                                            |
| :------------- | :------------------- | :----------------------------------------------------------------------------------------------- |
| `DATABASE_URL` | Recommended          | Full connection string (`postgres://user:password@db-host:5432/kusuriso` or `postgresql://...`). |
| `PGHOST`       | If no `DATABASE_URL` | PostgreSQL hostname (default `localhost`).                                                       |
| `PGPORT`       | If no `DATABASE_URL` | PostgreSQL port (default `5432`).                                                                |
| `PGUSER`       | If no `DATABASE_URL` | PostgreSQL username.                                                                             |
| `PGPASSWORD`   | If no `DATABASE_URL` | PostgreSQL password (must not be `medicine-local-password`).                                     |
| `PGDATABASE`   | If no `DATABASE_URL` | PostgreSQL database name.                                                                        |

### Object Storage (MinIO / S3)

| Variable           | Required in Prod | Description & Example                                                                            |
| :----------------- | :--------------- | :----------------------------------------------------------------------------------------------- |
| `MINIO_ENDPOINT`   | Yes              | Internal S3 API URL used by Kusuriso server (`https://s3.internal:9000` or `http://minio:9000`). |
| `MINIO_PUBLIC_URL` | Yes              | Public browser-facing base URL for uploaded images; its origin is added to CSP `img-src`.        |
| `MINIO_BUCKET`     | Yes              | Target bucket name (e.g., `medicines`).                                                          |
| `MINIO_REGION`     | Optional         | S3 region (default `us-east-1`).                                                                 |
| `MINIO_ACCESS_KEY` | Yes              | S3 access key (must not be `minioadmin`).                                                        |
| `MINIO_SECRET_KEY` | Yes              | S3 secret key (must not be `minio-local-password`).                                              |

---

## 3. Build, Migration & Deployment

### Build the Production Image

```sh
docker build -t kusuriso:v1.0.0 .
```

### Run Database Migrations & Storage Setup

Kusuriso does **not** automatically run migrations on boot. On startup, `dist/server.js` verifies PostgreSQL connectivity, bucket accessibility, and that `schema_migrations` matches the latest SQL migration version.

Run migrations before starting or rolling out the new application container:

```sh
# Via Docker Compose
docker compose -f compose.yaml -f compose.production.yaml run --rm web npm run db:migrate
docker compose -f compose.yaml -f compose.production.yaml run --rm web npm run storage:setup

# Or directly against a built Node environment
npm run db:migrate
npm run storage:setup
```

> [!WARNING]
> **`db:seed` is strictly dev/demo-only.** Running `npm run db:seed` loads `database/seeds/demo-medicines.json` (`is_demo = true`) and intentionally throws an error (`Demo seed is disabled in production`) when `NODE_ENV=production`. Never seed demo data into a production database.

### Start / Deploy with Compose (Behind Reverse Proxy)

`compose.production.yaml` clears published host ports (`web`, `postgres`, `minio`) and exposes port `3000` only on the internal Docker network for a reverse proxy:

```sh
docker compose -f compose.yaml -f compose.production.yaml up -d
```

Ensure your reverse proxy sets `Host`, `X-Forwarded-Proto: https`, and `Origin` headers cleanly, and connects over HTTPS when `COOKIE_SECURE=true`.

---

## 4. Health Probes, Logging & Graceful Shutdown

### Health & Readiness Endpoints

| Endpoint                                  | Purpose                                                                                                                          | Success Response                                                     | Failure Response                                |
| :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- | :---------------------------------------------- |
| `GET /health/live` (alias `GET /healthz`) | Process liveness probe (used by Dockerfile `HEALTHCHECK` on `http://127.0.0.1:3000/health/live`)                                 | `200` `{"status":"ok"}`                                              | Non-200 / connection refused                    |
| `GET /health/ready` (alias `GET /readyz`) | Dependency readiness probe; verifies PostgreSQL (`SELECT 1`, 2000ms timeout) and S3 bucket (`HeadBucketCommand`, 2000ms timeout) | `200` `{"status":"ready","checks":{"database":"up","storage":"up"}}` | `503` `{"status":"unavailable","checks":{...}}` |

Verify after deployment:

```sh
curl -fsS https://your-domain.example/health/live
curl -fsS https://your-domain.example/health/ready
```

### Structured Logging & Request Correlation

- Logs are emitted to `stdout` as structured JSON via `pino` (`service: "kusuriso"`, ISO-8601 timestamps, `level`, `requestId`, `method`, `path`, `status`, `durationMs`).
- Incoming `X-Request-Id` headers matching `/^[a-zA-Z0-9._-]{1,128}$/` are preserved and echoed back in the `X-Request-Id` response header and `/api/*` or SSR error responses; invalid or missing values are replaced with a generated UUID.
- Sensitive fields (`cookie`, `authorization`, `password`, `jwt`, `token`, `secret`, `accessKey`, `secretKey`) are redacted to `[REDACTED]`.

### Graceful Shutdown

`dist/server.js` traps `SIGINT` and `SIGTERM`, closes idle HTTP connections, stops accepting new requests, waits for active requests to finish, and drains the PostgreSQL connection pool (`pool.end()`).

---

## 5. Backup & Restore Procedures

Always take both a PostgreSQL backup and an object-storage backup before running migrations or destructive operations.

### PostgreSQL Backup

```sh
BACKUP_TS="$(date -u +%Y%m%dT%H%M%SZ)"
pg_dump \
  --dbname="$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="kusuriso-pg-${BACKUP_TS}.dump"
```

If running via Docker Compose:

```sh
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges > "kusuriso-pg-${BACKUP_TS}.dump"
```

### PostgreSQL Restore

```sh
# Stop web instances first so no writes occur during restore
pg_restore \
  --dbname="$DATABASE_URL" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  "kusuriso-pg-${BACKUP_TS}.dump"

# Verify schema_migrations and application compatibility
npm run db:migrate
```

### MinIO / S3 Bucket Backup & Restore

Using MinIO Client (`mc`):

```sh
# Configure alias once
mc alias set prod-minio "$MINIO_ENDPOINT" "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY"

# Backup bucket to local/off-site archive directory
mc mirror --preserve "prod-minio/${MINIO_BUCKET}" "./backups/minio-${BACKUP_TS}/"

# Restore from backup directory into bucket
mc mirror --preserve "./backups/minio-${BACKUP_TS}/" "prod-minio/${MINIO_BUCKET}"
```

Or using AWS CLI against any S3-compatible endpoint:

```sh
aws --endpoint-url "$MINIO_ENDPOINT" s3 sync "s3://${MINIO_BUCKET}" "./backups/s3-${BACKUP_TS}/"
aws --endpoint-url "$MINIO_ENDPOINT" s3 sync "./backups/s3-${BACKUP_TS}/" "s3://${MINIO_BUCKET}"
```

---

## 6. Rollback Procedure

SQL migrations in `database/migrations/` are forward-only. Plan schema changes to be backward-compatible when possible, and follow these steps to roll back a release:

1. **Quiesce or switch traffic away** if rolling back across a breaking schema change.
2. **Revert the application image** to the previous known-good release tag (e.g., `kusuriso:v1.0.0` -> previous tag) and restart the `web` service.
3. **If the failed release applied incompatible database migrations:**
   - Stop `web` containers.
   - Restore the pre-deploy PostgreSQL dump taken in Section 5 (`pg_restore --clean --if-exists`).
   - Restore the S3/MinIO bucket snapshot if images were deleted or overwritten.
   - Start the previous `web` image version.
4. **Verify health and smoke tests:**
   - Confirm `/health/live` returns `200` and `/health/ready` returns `200`.
   - Verify search (`GET /` and `GET /api/v1/medicines`) and admin login (`GET /admin/login`).
