import { afterEach, describe, expect, it, vi } from 'vitest'
import jwt from 'jsonwebtoken'

const secret = 'test-auth-secret-with-more-than-thirty-two-characters'
const mockedConfig: {
  admin: { user: string; password?: string; passwordHash?: string }
  jwt: { secret: string }
} = {
  admin: { user: 'test-admin', password: 'test-admin-password' },
  jwt: { secret },
}

vi.mock('../../src/config/env.js', () => ({
  config: mockedConfig,
}))

const { authenticateAdmin, hashPassword, revokeAdminToken, verifyAdminToken, verifyPasswordHash } =
  await import('../../src/services/auth.service.js')

afterEach(() => {
  mockedConfig.admin = { user: 'test-admin', password: 'test-admin-password' }
  vi.useRealTimers()
})

describe('password hashing', () => {
  it('hashes with scrypt$<saltHex>$<hashHex> using unique salts and verifies in constant time', () => {
    const firstHash = hashPassword('strong-admin-password')
    const secondHash = hashPassword('strong-admin-password')

    expect(firstHash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
    expect(secondHash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
    expect(firstHash).not.toBe(secondHash)

    expect(verifyPasswordHash('strong-admin-password', firstHash)).toBe(true)
    expect(verifyPasswordHash('wrong-password', firstHash)).toBe(false)
    expect(verifyPasswordHash('', firstHash)).toBe(false)
    expect(verifyPasswordHash('strong-admin-password', 'scrypt$short$hash')).toBe(false)
    expect(() => hashPassword('')).toThrow()
  })
})

describe('admin authentication', () => {
  it('issues an expiring token with unique jti and the expected identity and claims', () => {
    const firstToken = authenticateAdmin('test-admin', 'test-admin-password')
    const secondToken = authenticateAdmin('test-admin', 'test-admin-password')

    expect(verifyAdminToken(firstToken)).toBe(true)
    const firstPayload = jwt.verify(firstToken!, secret) as jwt.JwtPayload
    const secondPayload = jwt.verify(secondToken!, secret) as jwt.JwtPayload

    expect(firstPayload).toMatchObject({ role: 'admin', sub: 'test-admin', iss: 'kusuriso', aud: 'kusuriso-admin' })
    expect(typeof firstPayload.jti).toBe('string')
    expect(firstPayload.jti!.length).toBeGreaterThan(0)
    expect(firstPayload.jti).not.toBe(secondPayload.jti)
    expect(firstPayload.exp! - firstPayload.iat!).toBe(8 * 60 * 60)
  })

  it('prefers ADMIN_PASSWORD_HASH over ADMIN_PASSWORD when configured', () => {
    const hashed = hashPassword('hashed-only-password')
    mockedConfig.admin = {
      user: 'test-admin',
      password: 'plaintext-password',
      passwordHash: hashed,
    }

    expect(authenticateAdmin('test-admin', 'plaintext-password')).toBeUndefined()
    const token = authenticateAdmin('test-admin', 'hashed-only-password')
    expect(verifyAdminToken(token)).toBe(true)
  })

  it('supports ADMIN_PASSWORD_HASH without plaintext ADMIN_PASSWORD', () => {
    mockedConfig.admin = {
      user: 'test-admin',
      passwordHash: hashPassword('hash-only-secret'),
    }

    const token = authenticateAdmin('test-admin', 'hash-only-secret')
    expect(verifyAdminToken(token)).toBe(true)
    expect(authenticateAdmin('test-admin', 'wrong')).toBeUndefined()
  })

  it.each([
    ['wrong', 'test-admin-password'],
    ['test-admin', 'wrong'],
    ['', ''],
  ])('rejects invalid credentials for %s', (username, password) => {
    expect(authenticateAdmin(username, password)).toBeUndefined()
  })

  it.each([undefined, '', 'invalid.token', 'malformed'])('rejects a missing or invalid token %s', (token) => {
    expect(verifyAdminToken(token)).toBe(false)
  })

  it.each([
    { role: 'reader' },
    { sub: 'another-admin' },
    { iss: 'another-app' },
    { aud: 'another-audience' },
    { exp: 1 },
  ])('rejects a signed token with incorrect claims %o', (override) => {
    const token = jwt.sign(
      {
        role: 'admin',
        sub: 'test-admin',
        iss: 'kusuriso',
        aud: 'kusuriso-admin',
        jti: '11111111-1111-4111-8111-111111111111',
        ...override,
      },
      secret,
    )
    expect(verifyAdminToken(token)).toBe(false)
  })

  it('rejects a signed token without jti', () => {
    const token = jwt.sign({ role: 'admin', sub: 'test-admin', iss: 'kusuriso', aud: 'kusuriso-admin' }, secret)
    expect(verifyAdminToken(token)).toBe(false)
  })

  it('revokes a logged-out JWT before expiration and prunes expired revocations', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))

    const token = authenticateAdmin('test-admin', 'test-admin-password')!
    expect(verifyAdminToken(token)).toBe(true)

    revokeAdminToken(token)
    expect(verifyAdminToken(token)).toBe(false)

    // Invalid/malformed tokens are ignored safely
    expect(() => revokeAdminToken(undefined)).not.toThrow()
    expect(() => revokeAdminToken('not-a-jwt')).not.toThrow()

    // Advance past 8h token expiration so pruning runs on next check/issue
    vi.advanceTimersByTime(8 * 60 * 60 * 1000 + 1000)
    expect(verifyAdminToken(token)).toBe(false)

    const freshToken = authenticateAdmin('test-admin', 'test-admin-password')!
    expect(verifyAdminToken(freshToken)).toBe(true)
  })
})
