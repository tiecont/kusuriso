import { checkDatabaseSchema, migrateDatabase, pool, waitForDatabase } from '../database/database.js'

try {
  await waitForDatabase()
  if (process.argv[2] === 'migrate') await migrateDatabase()
  else if (process.argv[2] === 'seed') {
    if (process.env.NODE_ENV === 'production') throw new Error('Demo seed is disabled in production')
    await checkDatabaseSchema()
    const { seedDatabase } = await import('../database/seed.js')
    await seedDatabase()
  } else throw new Error('Use migrate or seed')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await pool.end()
}
