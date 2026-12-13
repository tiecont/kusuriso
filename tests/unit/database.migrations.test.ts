import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

process.env.NODE_ENV = 'test'
process.env.PGUSER ??= 'medicine'
process.env.PGPASSWORD ??= 'test-database-secret'
process.env.PGDATABASE ??= 'medicine'
process.env.ADMIN_USER ??= 'test-admin'
process.env.ADMIN_PASSWORD ??= 'test-admin-password-123'
process.env.JWT_SECRET ??= 'test-secret-with-more-than-thirty-two-characters'
process.env.COOKIE_SECURE = 'false'
process.env.MINIO_ENDPOINT ??= 'http://127.0.0.1:9000'
process.env.MINIO_PUBLIC_URL ??= 'http://127.0.0.1:9000'
process.env.MINIO_BUCKET ??= 'medicines'
process.env.MINIO_ACCESS_KEY ??= 'test-storage-user'
process.env.MINIO_SECRET_KEY ??= 'test-storage-password'

const { discoverSqlMigrations, getLatestMigrationVersion, loadSqlMigrations, parseMigrationFilename } =
  await import('../../src/database/migrations.js')
const { checkDatabaseSchema, migrateDatabase, pool } = await import('../../src/database/database.js')
const { loadSeedMedicines } = await import('../../src/database/seed.js')

const tempDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'kusuriso-migrations-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  vi.restoreAllMocks()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true })
  }
})

describe('SQL migrations discovery and ordering', () => {
  it('discovers and orders migrations 001..004 with latest version 4', async () => {
    const migrations = await loadSqlMigrations()
    expect(migrations.map((migration) => migration.version)).toEqual([1, 2, 3, 4])
    expect(migrations.map((migration) => migration.filename)).toEqual([
      '001_init_medicines.sql',
      '002_clear_unsplash_demo_urls.sql',
      '003_add_is_demo_column.sql',
      '004_enable_unaccent_trgm_search_indexes.sql',
    ])
    await expect(getLatestMigrationVersion()).resolves.toBe(4)

    const migration004 = migrations.find((migration) => migration.version === 4)!
    expect(migration004.sql).toContain('CREATE EXTENSION IF NOT EXISTS unaccent')
    expect(migration004.sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm')
    expect(migration004.sql).toContain('kusuriso_unaccent')
    expect(migration004.sql).toContain('kusuriso_array_unaccent')
    expect(migration004.sql).toContain('gin_trgm_ops')
  })

  it('rejects invalid filenames, duplicate versions, empty files, and empty directories', async () => {
    expect(() => parseMigrationFilename('invalid.sql')).toThrow('Invalid SQL migration filename')
    expect(() => parseMigrationFilename('000_zero.sql')).toThrow('Invalid SQL migration version')

    const badNameDir = await makeTempDir()
    await writeFile(path.join(badNameDir, 'bad-file.sql'), 'SELECT 1;')
    await expect(discoverSqlMigrations(badNameDir)).rejects.toThrow('Invalid SQL migration filename')

    const duplicateDir = await makeTempDir()
    await writeFile(path.join(duplicateDir, '001_first.sql'), 'SELECT 1;')
    await writeFile(path.join(duplicateDir, '001_second.sql'), 'SELECT 2;')
    await expect(discoverSqlMigrations(duplicateDir)).rejects.toThrow('Duplicate SQL migration version 1')

    const emptyFileDir = await makeTempDir()
    await writeFile(path.join(emptyFileDir, '001_empty.sql'), '   \n')
    await expect(loadSqlMigrations(emptyFileDir)).rejects.toThrow('is empty')

    const emptyDir = await makeTempDir()
    await expect(discoverSqlMigrations(emptyDir)).rejects.toThrow('No SQL migration files found')
  })
})

describe('schema version verification and runner', () => {
  it('accepts schema version 4 and rejects outdated or missing schemas', async () => {
    const querySpy = vi.spyOn(pool, 'query')
    querySpy.mockResolvedValueOnce({ rows: [{ version: 4 }] } as never)
    await expect(checkDatabaseSchema()).resolves.toBeUndefined()

    querySpy.mockResolvedValueOnce({ rows: [{ version: 3 }] } as never)
    await expect(checkDatabaseSchema()).rejects.toThrow('Database schema is missing or unsupported')

    querySpy.mockResolvedValueOnce({ rows: [] } as never)
    await expect(checkDatabaseSchema()).rejects.toThrow('Database schema is missing or unsupported')

    querySpy.mockRejectedValueOnce(Object.assign(new Error('missing table'), { code: '42P01' }))
    await expect(checkDatabaseSchema()).rejects.toThrow('Database schema is missing or unsupported')
  })

  it('applies only pending migrations inside a transaction', async () => {
    const poolQuery = vi.spyOn(pool, 'query')
    poolQuery.mockResolvedValueOnce({ rows: [] } as never)
    poolQuery.mockResolvedValueOnce({ rows: [{ version: 1 }, { version: 2 }, { version: 3 }] } as never)

    const clientQuery = vi.fn().mockResolvedValue({ rows: [] })
    const clientRelease = vi.fn()
    vi.spyOn(pool, 'connect').mockResolvedValue({
      query: clientQuery,
      release: clientRelease,
    } as never)

    await migrateDatabase()

    expect(clientQuery).toHaveBeenNthCalledWith(1, 'BEGIN')
    expect(clientQuery.mock.calls[1]?.[0]).toContain('CREATE EXTENSION IF NOT EXISTS unaccent')
    expect(clientQuery).toHaveBeenNthCalledWith(
      3,
      'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
      [4],
    )
    expect(clientQuery).toHaveBeenNthCalledWith(4, 'COMMIT')
    expect(clientRelease).toHaveBeenCalledTimes(1)
  })

  it('rolls back failed migration transactions', async () => {
    const poolQuery = vi.spyOn(pool, 'query')
    poolQuery.mockResolvedValueOnce({ rows: [] } as never)
    poolQuery.mockResolvedValueOnce({ rows: [{ version: 1 }, { version: 2 }, { version: 3 }] } as never)

    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error('syntax error'))
      .mockResolvedValueOnce({ rows: [] })
    const clientRelease = vi.fn()
    vi.spyOn(pool, 'connect').mockResolvedValue({
      query: clientQuery,
      release: clientRelease,
    } as never)

    await expect(migrateDatabase()).rejects.toThrow('syntax error')
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK')
    expect(clientRelease).toHaveBeenCalledTimes(1)
  })
})

describe('separated demo seed data', () => {
  it('loads 24 demo medicines across 8 categories and preserves initial slugs and search invariants', async () => {
    const medicines = await loadSeedMedicines()
    expect(medicines).toHaveLength(24)
    const slugs = medicines.map((medicine) => medicine.slug)
    expect(slugs).toEqual(
      expect.arrayContaining(['paracetamol', 'ibuprofen', 'cetirizine', 'omeprazole', 'amoxicillin', 'metformin']),
    )
    const categories = new Set(medicines.map((medicine) => medicine.category))
    expect(categories.size).toBe(8)
    for (const medicine of medicines) {
      const searchable = [medicine.name, medicine.genericName, ...medicine.brands].join(' ').toLowerCase()
      expect(searchable).not.toContain('khó thở')
      expect(searchable).not.toContain('kho tho')
    }

    const serverSource = await readFile(path.resolve(process.cwd(), 'src/server.ts'), 'utf8')
    const databaseSource = await readFile(path.resolve(process.cwd(), 'src/database/database.ts'), 'utf8')
    expect(serverSource).not.toContain('seed')
    expect(databaseSource).not.toContain('seedMedicines')
  })
})
