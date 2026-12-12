import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const healthRepository = vi.hoisted(() => ({
  checkReadiness: vi.fn(),
}))

const imageStorage = vi.hoisted(() => ({
  isStorageReady: vi.fn(),
}))

vi.mock('../../src/repositories/health.repository.js', () => healthRepository)
vi.mock('../../src/services/image-storage.service.js', () => imageStorage)

const { getReadinessStatus, isReady } = await import('../../src/services/health.service.js')
const { default: healthRoutes } = await import('../../src/routes/health.routes.js')

const app = express()
app.use(healthRoutes)

beforeEach(() => {
  vi.resetAllMocks()
})

describe('health service and routes', () => {
  it('returns ready when both PostgreSQL and MinIO are up', async () => {
    healthRepository.checkReadiness.mockResolvedValue(undefined)
    imageStorage.isStorageReady.mockResolvedValue(true)

    await expect(getReadinessStatus()).resolves.toEqual({
      isReady: true,
      checks: { database: 'up', storage: 'up' },
    })
    await expect(isReady()).resolves.toBe(true)

    for (const path of ['/readyz', '/health/ready']) {
      const response = await request(app).get(path)
      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        status: 'ready',
        checks: { database: 'up', storage: 'up' },
      })
    }
  })

  it('returns 503 when PostgreSQL is down even if MinIO is up', async () => {
    healthRepository.checkReadiness.mockRejectedValue(new Error('db down'))
    imageStorage.isStorageReady.mockResolvedValue(true)

    await expect(getReadinessStatus()).resolves.toEqual({
      isReady: false,
      checks: { database: 'down', storage: 'up' },
    })
    await expect(isReady()).resolves.toBe(false)

    for (const path of ['/readyz', '/health/ready']) {
      const response = await request(app).get(path)
      expect(response.status).toBe(503)
      expect(response.body).toEqual({
        status: 'unavailable',
        checks: { database: 'down', storage: 'up' },
      })
    }
  })

  it('returns 503 when MinIO is down even if PostgreSQL is up', async () => {
    healthRepository.checkReadiness.mockResolvedValue(undefined)
    imageStorage.isStorageReady.mockResolvedValue(false)

    await expect(getReadinessStatus()).resolves.toEqual({
      isReady: false,
      checks: { database: 'up', storage: 'down' },
    })
    await expect(isReady()).resolves.toBe(false)

    for (const path of ['/readyz', '/health/ready']) {
      const response = await request(app).get(path)
      expect(response.status).toBe(503)
      expect(response.body).toEqual({
        status: 'unavailable',
        checks: { database: 'up', storage: 'down' },
      })
    }
  })

  it('keeps /healthz and /health/live returning 200 when dependencies are down', async () => {
    healthRepository.checkReadiness.mockRejectedValue(new Error('db down'))
    imageStorage.isStorageReady.mockResolvedValue(false)

    for (const path of ['/healthz', '/health/live']) {
      const response = await request(app).get(path)
      expect(response.status).toBe(200)
      expect(response.body).toEqual({ status: 'ok' })
    }
  })
})
