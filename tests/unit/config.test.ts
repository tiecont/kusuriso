import { describe, expect, it } from 'vitest'
import { hashPassword } from '../../src/helpers/password.js'

const validHash = hashPassword('a-strong-admin-password')

const valid: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  PORT: '3000',
  PGHOST: 'db.example',
  PGPORT: '5432',
  PGUSER: 'medicine',
  PGPASSWORD: 'database-secret',
  PGDATABASE: 'medicine',
  ADMIN_USER: 'owner',
  ADMIN_PASSWORD: 'a-strong-admin-password',
  JWT_SECRET: 'random-jwt-secret-at-least-32-characters',
  COOKIE_SECURE: 'true',
  MINIO_ENDPOINT: 'https://storage.example',
  MINIO_PUBLIC_URL: 'https://cdn.example',
  MINIO_BUCKET: 'medicines',
  MINIO_ACCESS_KEY: 'storage-user',
  MINIO_SECRET_KEY: 'storage-secret',
}

Object.assign(process.env, valid)
const { parseConfig } = await import('../../src/config/env.js')

describe('environment configuration', () => {
  it('uses DATABASE_URL exclusively when present', () => {
    const result = parseConfig({
      ...valid,
      DATABASE_URL: 'postgres://url-user:url-password@remote.example:5433/other',
    })
    expect(result.database).toEqual({
      connectionString: 'postgres://url-user:url-password@remote.example:5433/other',
    })
  })

  it('accepts postgresql:// protocol and applies defaults in development', () => {
    const devEnv: NodeJS.ProcessEnv = {
      PGUSER: 'medicine',
      PGPASSWORD: 'dev-password',
      PGDATABASE: 'medicine',
      ADMIN_USER: 'owner',
      ADMIN_PASSWORD: 'short-dev-password',
      JWT_SECRET: 'random-jwt-secret-at-least-32-characters',
      MINIO_ENDPOINT: 'http://localhost:9000',
      MINIO_PUBLIC_URL: 'http://localhost:9000',
      MINIO_BUCKET: 'medicines',
      MINIO_ACCESS_KEY: 'minioadmin',
      MINIO_SECRET_KEY: 'minio-local-password',
    }
    const result = parseConfig(devEnv)
    expect(result.nodeEnv).toBe('development')
    expect(result.port).toBe(3000)
    expect(result.jwt.cookieSecure).toBe(false)
    expect(result.database).toEqual({
      host: 'localhost',
      port: 5432,
      user: 'medicine',
      password: 'dev-password',
      database: 'medicine',
    })
    expect(result.minio.region).toBe('us-east-1')

    const withPostgresqlUrl = parseConfig({
      ...devEnv,
      DATABASE_URL: 'postgresql://u:p@db.internal:5432/kusuriso',
      PGPASSWORD: undefined,
    })
    expect(withPostgresqlUrl.database).toEqual({
      connectionString: 'postgresql://u:p@db.internal:5432/kusuriso',
    })
  })

  it('accepts ADMIN_PASSWORD_HASH in production without plaintext ADMIN_PASSWORD', () => {
    const result = parseConfig({
      ...valid,
      ADMIN_PASSWORD: undefined,
      ADMIN_PASSWORD_HASH: validHash,
    })
    expect(result.admin).toEqual({
      user: 'owner',
      passwordHash: validHash,
    })
  })

  it.each([
    [{ JWT_SECRET: 'short' }, 'JWT_SECRET'],
    [{ JWT_SECRET: 'local-only-secret-with-more-than-32-chars' }, 'JWT_SECRET'],
    [{ ADMIN_PASSWORD: undefined }, 'ADMIN_PASSWORD'],
    [{ ADMIN_PASSWORD: 'change-this-admin-password' }, 'ADMIN_PASSWORD'],
    [{ ADMIN_PASSWORD: 'short-pass' }, 'ADMIN_PASSWORD'],
    [{ ADMIN_PASSWORD: 'admin123', NODE_ENV: 'development', COOKIE_SECURE: 'false' }, 'ADMIN_PASSWORD'],
    [{ ADMIN_PASSWORD: undefined, ADMIN_PASSWORD_HASH: 'not-a-valid-hash' }, 'ADMIN_PASSWORD_HASH'],
    [{ ADMIN_PASSWORD: undefined, ADMIN_PASSWORD_HASH: 'scrypt$abcd$ef01' }, 'ADMIN_PASSWORD_HASH'],
    [{ ADMIN_PASSWORD: undefined, ADMIN_PASSWORD_HASH: 'change-this-hash' }, 'ADMIN_PASSWORD_HASH'],
    [{ ADMIN_PASSWORD: 'admin123', ADMIN_PASSWORD_HASH: validHash }, 'ADMIN_PASSWORD'],
    [{ ADMIN_USER: 'your-admin-user' }, 'ADMIN_USER'],
    [{ PGPASSWORD: undefined }, 'PGPASSWORD'],
    [{ PGPASSWORD: 'medicine-local-password' }, 'PGPASSWORD'],
    [{ PGUSER: undefined }, 'PGUSER'],
    [{ PGDATABASE: '' }, 'PGDATABASE'],
    [{ PGPORT: '70000' }, 'PGPORT'],
    [{ PORT: '0' }, 'PORT'],
    [{ PORT: 'not-a-port' }, 'PORT'],
    [{ NODE_ENV: 'staging' }, 'NODE_ENV'],
    [{ MINIO_SECRET_KEY: undefined }, 'MINIO_SECRET_KEY'],
    [{ MINIO_SECRET_KEY: 'minio-local-password' }, 'MINIO_SECRET_KEY'],
    [{ MINIO_ACCESS_KEY: 'minioadmin' }, 'MINIO_ACCESS_KEY'],
    [{ MINIO_ENDPOINT: 'ftp://storage.example' }, 'MINIO_ENDPOINT'],
    [{ MINIO_PUBLIC_URL: 'not-a-url' }, 'MINIO_PUBLIC_URL'],
    [{ MINIO_BUCKET: '<bucket>' }, 'MINIO_BUCKET'],
    [{ COOKIE_SECURE: 'false' }, 'COOKIE_SECURE'],
    [{ COOKIE_SECURE: 'yes', NODE_ENV: 'development' }, 'COOKIE_SECURE'],
    [{ DATABASE_URL: 'postgres://bad' }, 'DATABASE_URL'],
    [{ DATABASE_URL: 'http://user:pass@host:5432/db' }, 'DATABASE_URL'],
    [{ DATABASE_URL: 'postgres://user:pass@host:5432/' }, 'DATABASE_URL'],
    [{ DATABASE_URL: 'postgres://user:medicine-local-password@host:5432/db' }, 'DATABASE_URL'],
  ])('fails fast for invalid %o', (override, name) => {
    expect(() => parseConfig({ ...valid, ...override })).toThrow(name)
  })
})
