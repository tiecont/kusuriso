import type { PoolConfig } from 'pg'
import { z } from 'zod'
import { isValidPasswordHash } from '../helpers/password.js'

export type Config = {
  nodeEnv: 'development' | 'test' | 'production'
  port: number
  database: PoolConfig
  admin: { user: string; password?: string; passwordHash?: string }
  jwt: { secret: string; cookieSecure: boolean }
  minio: {
    endpoint: string
    publicUrl: string
    bucket: string
    region: string
    accessKey: string
    secretKey: string
  }
}

const PLACEHOLDER_PATTERN = /^(change-this|replace-with|your-|<)/i

function requiredEnvString(name: string) {
  return z
    .string({ error: `${name} is required and must not be a placeholder` })
    .trim()
    .min(1, `${name} is required and must not be a placeholder`)
    .refine((value) => !PLACEHOLDER_PATTERN.test(value), `${name} is required and must not be a placeholder`)
}

function portSchema(name: string, defaultPort: number) {
  return z
    .string()
    .optional()
    .transform((value) => (value === undefined ? defaultPort : Number(value.trim() || NaN)))
    .refine((port) => Number.isInteger(port) && port >= 1 && port <= 65535, `${name} must be a valid TCP port`)
}

function httpUrlSchema(name: string) {
  return requiredEnvString(name).refine((value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
      return false
    }
  }, `${name} must be an HTTP URL`)
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'], {
        error: 'NODE_ENV must be development, test, or production',
      })
      .default('development'),
    PORT: portSchema('PORT', 3000),
    COOKIE_SECURE: z
      .string()
      .optional()
      .refine((value) => value === undefined || value === '' || value === 'true' || value === 'false', {
        message: 'COOKIE_SECURE must be true or false',
      })
      .transform((value) => value === 'true'),
    DATABASE_URL: z.string().trim().optional(),
    PGHOST: z.string().trim().optional(),
    PGPORT: portSchema('PGPORT', 5432),
    PGUSER: z.string().optional(),
    PGPASSWORD: z.string().optional(),
    PGDATABASE: z.string().optional(),
    ADMIN_USER: requiredEnvString('ADMIN_USER'),
    ADMIN_PASSWORD: z.string().trim().optional(),
    ADMIN_PASSWORD_HASH: z.string().trim().optional(),
    JWT_SECRET: requiredEnvString('JWT_SECRET'),
    MINIO_ENDPOINT: httpUrlSchema('MINIO_ENDPOINT'),
    MINIO_PUBLIC_URL: httpUrlSchema('MINIO_PUBLIC_URL'),
    MINIO_BUCKET: requiredEnvString('MINIO_BUCKET'),
    MINIO_REGION: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : 'us-east-1')),
    MINIO_ACCESS_KEY: requiredEnvString('MINIO_ACCESS_KEY'),
    MINIO_SECRET_KEY: requiredEnvString('MINIO_SECRET_KEY'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && !data.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      })
    }

    if (data.DATABASE_URL) {
      let url: URL | undefined
      try {
        url = new URL(data.DATABASE_URL)
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL must be a valid PostgreSQL URL',
        })
      }

      if (url) {
        if (
          !['postgres:', 'postgresql:'].includes(url.protocol) ||
          !url.hostname ||
          !url.username ||
          !url.password ||
          !url.pathname.slice(1)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL must include host, user, password, and database',
          })
        } else if (data.NODE_ENV === 'production' && decodeURIComponent(url.password) === 'medicine-local-password') {
          ctx.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL uses a development password',
          })
        }
      }
    } else {
      for (const [key, rawValue] of [
        ['PGUSER', data.PGUSER],
        ['PGPASSWORD', data.PGPASSWORD],
        ['PGDATABASE', data.PGDATABASE],
      ] as const) {
        const result = requiredEnvString(key).safeParse(rawValue)
        if (!result.success) {
          for (const issue of result.error.issues) {
            ctx.addIssue({ code: 'custom', path: [key], message: issue.message })
          }
        }
      }

      if (data.NODE_ENV === 'production' && data.PGPASSWORD?.trim() === 'medicine-local-password') {
        ctx.addIssue({
          code: 'custom',
          path: ['PGPASSWORD'],
          message: 'PGPASSWORD uses a development password',
        })
      }
    }

    const adminPassword = data.ADMIN_PASSWORD || undefined
    const adminPasswordHash = data.ADMIN_PASSWORD_HASH || undefined

    if (adminPasswordHash) {
      if (PLACEHOLDER_PATTERN.test(adminPasswordHash) || !isValidPasswordHash(adminPasswordHash)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_PASSWORD_HASH'],
          message: 'ADMIN_PASSWORD_HASH must be a valid scrypt$<saltHex>$<hashHex> hash',
        })
      }
    } else {
      const passwordResult = requiredEnvString('ADMIN_PASSWORD').safeParse(adminPassword)
      if (!passwordResult.success) {
        for (const issue of passwordResult.error.issues) {
          ctx.addIssue({ code: 'custom', path: ['ADMIN_PASSWORD'], message: issue.message })
        }
      }
    }

    if (adminPassword) {
      if (PLACEHOLDER_PATTERN.test(adminPassword)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_PASSWORD'],
          message: 'ADMIN_PASSWORD is required and must not be a placeholder',
        })
      } else if (adminPassword === 'admin123' || (data.NODE_ENV === 'production' && adminPassword.length < 12)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_PASSWORD'],
          message: 'ADMIN_PASSWORD is weak',
        })
      }
    }

    if (data.JWT_SECRET.length < 32 || /^(local-only|development-jwt)/.test(data.JWT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 random characters',
      })
    }

    if (
      data.NODE_ENV === 'production' &&
      (data.MINIO_ACCESS_KEY === 'minioadmin' || data.MINIO_SECRET_KEY === 'minio-local-password')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['MINIO_SECRET_KEY'],
        message: 'MINIO_ACCESS_KEY or MINIO_SECRET_KEY uses development credentials',
      })
    }
  })

export function parseConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '))
  }

  const data = parsed.data
  const database: PoolConfig = data.DATABASE_URL
    ? { connectionString: data.DATABASE_URL }
    : {
        host: data.PGHOST || 'localhost',
        port: data.PGPORT,
        user: data.PGUSER?.trim() ?? '',
        password: data.PGPASSWORD?.trim() ?? '',
        database: data.PGDATABASE?.trim() ?? '',
      }

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    database,
    admin: {
      user: data.ADMIN_USER,
      ...(data.ADMIN_PASSWORD ? { password: data.ADMIN_PASSWORD } : {}),
      ...(data.ADMIN_PASSWORD_HASH ? { passwordHash: data.ADMIN_PASSWORD_HASH } : {}),
    },
    jwt: { secret: data.JWT_SECRET, cookieSecure: data.COOKIE_SECURE },
    minio: {
      endpoint: data.MINIO_ENDPOINT,
      publicUrl: data.MINIO_PUBLIC_URL,
      bucket: data.MINIO_BUCKET,
      region: data.MINIO_REGION,
      accessKey: data.MINIO_ACCESS_KEY,
      secretKey: data.MINIO_SECRET_KEY,
    },
  }
}

export const config = parseConfig(process.env)
