import { PassThrough } from 'node:stream'
import { fileURLToPath } from 'node:url'
import express from 'express'
import request from 'supertest'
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

const { createLogger, logger, requestLog, resolveRequestId } =
  await import('../../src/middlewares/request-log.middleware.js')
const { errorHandler, notFound } = await import('../../src/middlewares/error.middleware.js')

function createTestApp() {
  const testApp = express()
  testApp.set('view engine', 'pug')
  testApp.set('views', fileURLToPath(new URL('../../src/views/', import.meta.url)))
  testApp.use(requestLog)
  testApp.get('/api/boom', () => {
    throw new Error('api failure')
  })
  testApp.get('/web-boom', () => {
    throw new Error('web failure')
  })
  testApp.use(notFound)
  testApp.use(errorHandler)
  return testApp
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('structured logging and request id', () => {
  it('propagates valid X-Request-Id and rejects unsafe values', () => {
    expect(resolveRequestId('req-abc_123.45')).toBe('req-abc_123.45')
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/i)
    expect(resolveRequestId('bad header with spaces')).toMatch(/^[0-9a-f-]{36}$/i)
  })

  it('redacts sensitive fields in pino JSON logs', () => {
    const chunks: string[] = []
    const stream = new PassThrough()
    stream.on('data', (chunk: Buffer) => {
      chunks.push(chunk.toString('utf8'))
    })

    const testLogger = createLogger(stream, 'info')
    testLogger.info(
      {
        requestId: 'req-123',
        cookie: 'kusuriso_admin=secret-cookie',
        authorization: 'Bearer secret-jwt',
        password: 'super-secret-password',
        jwt: 'header.payload.sig',
        req: { headers: { cookie: 'a=b', authorization: 'Bearer xyz' } },
      },
      'redaction check',
    )

    const output = chunks.join('')
    const parsed = JSON.parse(output) as Record<string, unknown>
    expect(parsed.level).toBe('info')
    expect(parsed.requestId).toBe('req-123')
    expect(output).not.toContain('secret-cookie')
    expect(output).not.toContain('secret-jwt')
    expect(output).not.toContain('super-secret-password')
    expect(output).not.toContain('header.payload.sig')
    expect(output).not.toContain('Bearer xyz')
    expect(parsed.cookie).toBe('[REDACTED]')
    expect(parsed.authorization).toBe('[REDACTED]')
    expect(parsed.password).toBe('[REDACTED]')
    expect(parsed.jwt).toBe('[REDACTED]')
  })

  it('sets X-Request-Id and logs completion metadata', async () => {
    const infoSpy = vi.spyOn(logger, 'info')
    const testApp = createTestApp()

    const response = await request(testApp).get('/api/missing').set('X-Request-Id', 'trace-42')
    expect(response.headers['x-request-id']).toBe('trace-42')
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'trace-42',
        method: 'GET',
        path: '/api/missing',
        status: 404,
      }),
      'request completed',
    )
  })
})

describe('error and not-found formatting', () => {
  it('returns JSON { error, requestId } for /api/* 404 and 500 responses', async () => {
    const errorSpy = vi.spyOn(logger, 'error')
    const testApp = createTestApp()

    const missingApi = await request(testApp).get('/api/v1/unknown').set('X-Request-Id', 'req-api-404')
    expect(missingApi.status).toBe(404)
    expect(missingApi.headers['content-type']).toContain('application/json')
    expect(missingApi.body).toEqual({
      error: 'Không tìm thấy tài nguyên.',
      requestId: 'req-api-404',
    })

    const errorApi = await request(testApp).get('/api/boom').set('X-Request-Id', 'req-api-500')
    expect(errorApi.status).toBe(500)
    expect(errorApi.headers['content-type']).toContain('application/json')
    expect(errorApi.body).toEqual({
      error: 'Đã có lỗi xảy ra. Vui lòng thử lại sau.',
      requestId: 'req-api-500',
    })
    expect(errorSpy).toHaveBeenCalled()
  })

  it('returns Pug SSR HTML pages for web 404 and 500 responses', async () => {
    const testApp = createTestApp()

    const missingWeb = await request(testApp).get('/missing-page').set('X-Request-Id', 'req-web-404')
    expect(missingWeb.status).toBe(404)
    expect(missingWeb.headers['content-type']).toContain('text/html')
    expect(missingWeb.text).toContain('Không tìm thấy trang')

    const errorWeb = await request(testApp).get('/web-boom').set('X-Request-Id', 'req-web-500')
    expect(errorWeb.status).toBe(500)
    expect(errorWeb.headers['content-type']).toContain('text/html')
    expect(errorWeb.text).toContain('<!DOCTYPE html>')
    expect(errorWeb.text).toContain('Đã có lỗi xảy ra')
    expect(errorWeb.text).toContain('req-web-500')
  })
})
