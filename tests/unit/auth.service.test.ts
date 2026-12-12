import { describe, expect, it, vi } from 'vitest'
import jwt from 'jsonwebtoken'

vi.mock('../../src/config/env.js', () => ({
  config: {
    admin: { user: 'test-admin', password: 'test-admin-password' },
    jwt: { secret: 'test-auth-secret-with-more-than-thirty-two-characters' },
  },
}))

const { authenticateAdmin, verifyAdminToken } = await import('../../src/services/auth.service.js')
const secret = 'test-auth-secret-with-more-than-thirty-two-characters'

describe('admin authentication', () => {
  it('issues an expiring token with the expected identity and claims', () => {
    const token = authenticateAdmin('test-admin', 'test-admin-password')
    expect(verifyAdminToken(token)).toBe(true)
    const payload = jwt.verify(token!, secret) as jwt.JwtPayload
    expect(payload).toMatchObject({ role: 'admin', sub: 'test-admin', iss: 'kusuriso', aud: 'kusuriso-admin' })
    expect(payload.exp! - payload.iat!).toBe(8 * 60 * 60)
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
      { role: 'admin', sub: 'test-admin', iss: 'kusuriso', aud: 'kusuriso-admin', ...override },
      secret,
    )
    expect(verifyAdminToken(token)).toBe(false)
  })
})
