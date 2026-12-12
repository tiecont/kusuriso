import { timingSafeEqual } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from '../config/env.js'

export function authenticateAdmin(username: string, password: string): string | undefined {
  if (!secureEquals(username, config.admin.user) || !secureEquals(password, config.admin.password)) return undefined
  return jwt.sign({ role: 'admin' }, config.jwt.secret, {
    algorithm: 'HS256',
    subject: config.admin.user,
    issuer: 'kusuriso',
    audience: 'kusuriso-admin',
    expiresIn: '8h',
  })
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false
  try {
    const payload = jwt.verify(token, config.jwt.secret, {
      algorithms: ['HS256'],
      issuer: 'kusuriso',
      audience: 'kusuriso-admin',
    })
    return typeof payload !== 'string' && payload.role === 'admin' && payload.sub === config.admin.user
  } catch {
    return false
  }
}

function secureEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}
