import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'
import pino, { type DestinationStream, type LevelWithSilent, type Logger } from 'pino'
import { config } from '../config/env.js'

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/

const REDACTED_PATHS = [
  'cookie',
  'authorization',
  'password',
  'jwt',
  'token',
  'secret',
  'accessKey',
  'secretKey',
  '*.cookie',
  '*.authorization',
  '*.password',
  '*.jwt',
  '*.token',
  '*.secret',
  '*.accessKey',
  '*.secretKey',
  'req.headers.cookie',
  'req.headers.authorization',
  'headers.cookie',
  'headers.authorization',
]

export function createLogger(destination?: DestinationStream, level?: LevelWithSilent): Logger {
  const options: pino.LoggerOptions = {
    level: level ?? (config.nodeEnv === 'test' ? 'silent' : 'info'),
    base: { service: 'kusuriso' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
    },
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
  }

  return destination ? pino(options, destination) : pino(options)
}

export const logger = createLogger()

export function resolveRequestId(incomingHeader: string | undefined): string {
  const trimmed = incomingHeader?.trim()
  if (trimmed && REQUEST_ID_PATTERN.test(trimmed)) {
    return trimmed
  }
  return randomUUID()
}

export const requestLog: RequestHandler = (req, res, next) => {
  const requestId = resolveRequestId(req.get('x-request-id'))
  const startedAtMs = performance.now()
  res.setHeader('X-Request-Id', requestId)
  res.locals.requestId = requestId

  res.on('finish', () => {
    logger.info(
      {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - startedAtMs),
      },
      'request completed',
    )
  })

  next()
}
