import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from '../config/env.js'
import { hashPassword, secureEquals, verifyPasswordHash } from '../helpers/password.js'

export { hashPassword, verifyPasswordHash }

const MAX_REVOKED_TOKENS = 10_000
const DEFAULT_TOKEN_TTL_MS = 8 * 60 * 60 * 1000
const revokedTokens = new Map<string, number>()

function pruneRevokedTokens(nowMs = Date.now()): void {
  for (const [jti, expiresAtMs] of revokedTokens) {
    if (expiresAtMs <= nowMs) revokedTokens.delete(jti)
  }
}

function isTokenRevoked(jti: string): boolean {
  const expiresAtMs = revokedTokens.get(jti)
  if (expiresAtMs === undefined) return false
  if (expiresAtMs <= Date.now()) {
    revokedTokens.delete(jti)
    return false
  }
  return true
}

function verifyAdminJwt(token: string): jwt.JwtPayload | undefined {
  try {
    const payload = jwt.verify(token, config.jwt.secret, {
      algorithms: ['HS256'],
      issuer: 'kusuriso',
      audience: 'kusuriso-admin',
    })
    if (
      typeof payload === 'string' ||
      payload.role !== 'admin' ||
      payload.sub !== config.admin.user ||
      typeof payload.jti !== 'string' ||
      payload.jti.length === 0
    ) {
      return undefined
    }
    return payload
  } catch {
    return undefined
  }
}

/** Authenticates admin credentials and signs a revocable HS256 JWT with a unique `jti`. */
export function authenticateAdmin(username: string, password: string): string | undefined {
  if (!secureEquals(username, config.admin.user)) return undefined

  const isPasswordValid = config.admin.passwordHash
    ? verifyPasswordHash(password, config.admin.passwordHash)
    : config.admin.password
      ? secureEquals(password, config.admin.password)
      : false

  if (!isPasswordValid) return undefined

  return jwt.sign({ role: 'admin' }, config.jwt.secret, {
    algorithm: 'HS256',
    subject: config.admin.user,
    issuer: 'kusuriso',
    audience: 'kusuriso-admin',
    expiresIn: '8h',
    jwtid: randomUUID(),
  })
}

/** Verifies an admin JWT's signature, claims, expiration, and revocation status. */
export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false
  pruneRevokedTokens()
  const payload = verifyAdminJwt(token)
  if (!payload?.jti) return false
  return !isTokenRevoked(payload.jti)
}

/** Adds a valid admin JWT's `jti` to the bounded in-memory revocation store until expiration. */
export function revokeAdminToken(token: string | undefined): void {
  if (!token) return
  const payload = verifyAdminJwt(token)
  if (!payload?.jti) return

  pruneRevokedTokens()
  if (!revokedTokens.has(payload.jti) && revokedTokens.size >= MAX_REVOKED_TOKENS) {
    const oldestKey = revokedTokens.keys().next().value
    if (oldestKey !== undefined) revokedTokens.delete(oldestKey)
  }
  const expiresAtMs = typeof payload.exp === 'number' ? payload.exp * 1000 : Date.now() + DEFAULT_TOKEN_TTL_MS
  revokedTokens.set(payload.jti, expiresAtMs)
}
