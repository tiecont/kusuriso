import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3'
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

const { isStorageReady } = await import('../../src/services/image-storage.service.js')

afterEach(() => {
  vi.restoreAllMocks()
})

describe('image storage readiness', () => {
  it('returns true when HeadBucketCommand succeeds', async () => {
    const sendSpy = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never)

    await expect(isStorageReady()).resolves.toBe(true)
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(sendSpy.mock.calls[0]?.[0]).toBeInstanceOf(HeadBucketCommand)
  })

  it('returns false immediately without retrying when HeadBucketCommand fails', async () => {
    const sendSpy = vi.spyOn(S3Client.prototype, 'send').mockRejectedValue(new Error('minio unreachable'))

    await expect(isStorageReady()).resolves.toBe(false)
    expect(sendSpy).toHaveBeenCalledTimes(1)
  })

  it('aborts and returns false when HeadBucketCommand exceeds timeout', async () => {
    vi.spyOn(S3Client.prototype, 'send').mockImplementation(
      (_command, options) =>
        new Promise((_resolve, reject) => {
          options?.abortSignal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )

    await expect(isStorageReady(25)).resolves.toBe(false)
  })
})
