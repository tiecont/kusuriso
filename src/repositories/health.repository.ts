import { pool } from '../database/database.js'

export async function checkReadiness(): Promise<void> {
  await pool.query('SELECT 1 FROM schema_migrations LIMIT 1')
}
