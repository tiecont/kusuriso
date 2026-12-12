import { app } from './app.js'
import { config } from './config/env.js'
import { checkDatabaseSchema, pool, waitForDatabase } from './database/database.js'
import { logger } from './middlewares/request-log.middleware.js'
import { checkImageStorage } from './services/image-storage.service.js'

try {
  await Promise.all([waitForDatabase(), checkImageStorage()])
  await checkDatabaseSchema()
  const httpServer = app.listen(config.port, () => {
    logger.info({ port: config.port, nodeEnv: config.nodeEnv }, 'Kusuriso is listening')
  })

  let isStopping = false
  function shutdown(): void {
    if (isStopping) return
    isStopping = true
    httpServer.close(async (error) => {
      try {
        await pool.end()
      } catch (poolError) {
        logger.error({ err: poolError }, 'Failed to close database pool')
        process.exitCode = 1
      }
      if (error) {
        logger.error({ err: error }, 'Failed to close HTTP server')
        process.exitCode = 1
      }
    })
    httpServer.closeIdleConnections()
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
} catch (error) {
  logger.error({ err: error }, 'Application startup failed')
  await pool.end()
  process.exitCode = 1
}
