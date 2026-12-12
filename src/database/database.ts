import pg from 'pg'
import { config } from '../config/env.js'
import { getLatestMigrationVersion, loadSqlMigrations } from './migrations.js'

const { Pool } = pg

export const pool = new Pool({ ...config.database, max: 10 })

export async function waitForDatabase(): Promise<void> {
  let connected = false
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      await pool.query('SELECT 1')
      connected = true
      break
    } catch (error) {
      if (attempt === 29) throw error
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }

  if (!connected) throw new Error('Could not connect to PostgreSQL')
}

export async function checkDatabaseSchema(migrationsDir?: string): Promise<void> {
  const expectedVersion = await getLatestMigrationVersion(migrationsDir)
  let version: number | undefined
  try {
    const { rows } = await pool.query<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1',
    )
    version = rows[0]?.version
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '42P01') {
      throw new Error('Database schema is missing or unsupported; run npm run db:migrate', { cause: error })
    }
    throw error
  }

  if (version !== expectedVersion) {
    throw new Error('Database schema is missing or unsupported; run npm run db:migrate')
  }
}

export async function migrateDatabase(migrationsDir?: string): Promise<void> {
  const migrations = await loadSqlMigrations(migrationsDir)

  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  )

  const { rows } = await pool.query<{ version: number }>('SELECT version FROM schema_migrations')
  const appliedVersions = new Set(rows.map((row) => row.version))

  for (const migration of migrations) {
    if (appliedVersions.has(migration.version)) continue

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(migration.sql)
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING', [
        migration.version,
      ])
      await client.query('COMMIT')
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // Ignore rollback failure so original migration error surfaces
      }
      throw error
    } finally {
      client.release()
    }
  }
}
