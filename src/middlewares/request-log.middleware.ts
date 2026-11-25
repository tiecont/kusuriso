import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

export const requestLog: RequestHandler = (req, res, next) => {
  const requestId = randomUUID()
  const started = performance.now()
  res.setHeader('X-Request-ID', requestId)
  res.locals.requestId = requestId
  res.on('finish', () => {
    console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', request_id: requestId,
      method: req.method, path: req.path, status: res.statusCode, duration_ms: Math.round(performance.now() - started) }))
  })
  next()
}
