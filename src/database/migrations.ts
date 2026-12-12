import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type SqlMigrationMeta = {
  version: number
  filename: string
  filePath: string
}

export type SqlMigration = SqlMigrationMeta & {
  sql: string
}

const MIGRATION_FILENAME_PATTERN = /^(\d+)_([a-z0-9_]+)\.sql$/i

export function resolveDatabaseAssetDir(subDir: 'migrations' | 'seeds'): string {
  const candidates = [
    fileURLToPath(new URL(`../../database/${subDir}`, import.meta.url)),
    fileURLToPath(new URL(`./${subDir}`, import.meta.url)),
    path.resolve(process.cwd(), 'database', subDir),
  ]

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }

  throw new Error(`Could not locate database/${subDir} directory (checked: ${candidates.join(', ')})`)
}

export function parseMigrationFilename(filename: string): number {
  const match = MIGRATION_FILENAME_PATTERN.exec(filename)
  if (!match) {
    throw new Error(`Invalid SQL migration filename "${filename}"; expected <version>_<description>.sql`)
  }
  const version = Number.parseInt(match[1]!, 10)
  if (!Number.isSafeInteger(version) || version <= 0) {
    throw new Error(`Invalid SQL migration version in "${filename}"`)
  }
  return version
}

export async function discoverSqlMigrations(migrationsDir?: string): Promise<SqlMigrationMeta[]> {
  const directory = migrationsDir ?? resolveDatabaseAssetDir('migrations')
  const entries = await readdir(directory, { withFileTypes: true })
  const seenVersions = new Set<number>()
  const migrations: SqlMigrationMeta[] = []

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.sql')) continue
    const version = parseMigrationFilename(entry.name)
    if (seenVersions.has(version)) {
      throw new Error(`Duplicate SQL migration version ${version} found in "${directory}"`)
    }
    seenVersions.add(version)
    migrations.push({
      version,
      filename: entry.name,
      filePath: path.join(directory, entry.name),
    })
  }

  migrations.sort((left, right) => left.version - right.version)
  if (migrations.length === 0) {
    throw new Error(`No SQL migration files found in "${directory}"`)
  }
  return migrations
}

export async function loadSqlMigrations(migrationsDir?: string): Promise<SqlMigration[]> {
  const discovered = await discoverSqlMigrations(migrationsDir)
  return Promise.all(
    discovered.map(async (migration) => {
      const sql = await readFile(migration.filePath, 'utf8')
      if (!sql.trim()) {
        throw new Error(`SQL migration file "${migration.filename}" is empty`)
      }
      return { ...migration, sql }
    }),
  )
}

export async function getLatestMigrationVersion(migrationsDir?: string): Promise<number> {
  const migrations = await discoverSqlMigrations(migrationsDir)
  const latest = migrations.at(-1)
  if (!latest) throw new Error('No SQL migration files found')
  return latest.version
}
