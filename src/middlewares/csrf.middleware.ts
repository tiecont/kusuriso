import { createHmac, randomBytes } from 'node:crypto'
import type { Request, RequestHandler, Response } from 'express'
import { config } from '../config/env.js'
import { secureEquals } from '../helpers/password.js'
import { cookieValue } from '../helpers/request.js'
import { stringValue } from '../helpers/string.js'

export const csrfCookieName = 'kusuriso_csrf'

const NONCE_HEX_PATTERN = /^[0-9a-f]{64}$/i

function signNonce(nonce: string): string {
  return createHmac('sha256', config.jwt.secret).update(`csrf:${nonce}`).digest('hex')
}

function isAdminPath(path: string): boolean {
  return path === '/admin' || path.startsWith('/admin/')
}

function setCsrfCookie(res: Response, token: string): void {
  res.cookie(csrfCookieName, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.jwt.cookieSecure,
    path: '/',
  })
}

/** Creates an HMAC-signed CSRF token (`<nonceHex>.<signatureHex>`). */
export function createCsrfToken(): string {
  const nonce = randomBytes(32).toString('hex')
  return `${nonce}.${signNonce(nonce)}`
}

/** Validates the format and HMAC signature of a CSRF token. */
export function isValidCsrfToken(token: string | undefined): token is string {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [nonce, signature] = parts
  if (!nonce || !signature || !NONCE_HEX_PATTERN.test(nonce) || !NONCE_HEX_PATTERN.test(signature)) {
    return false
  }
  return secureEquals(signature, signNonce(nonce))
}

/** Clears the CSRF cookie on logout. */
export function clearCsrfCookie(res: Response): void {
  res.clearCookie(csrfCookieName, {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.jwt.cookieSecure,
    path: '/',
  })
}

function ensureCsrfToken(req: Request, res: Response): string {
  const existing = cookieValue(req, csrfCookieName)
  if (isValidCsrfToken(existing)) return existing
  const created = createCsrfToken()
  setCsrfCookie(res, created)
  return created
}

/** Issues or preserves a signed CSRF cookie and exposes `res.locals.csrfToken` for SSR admin forms. */
export const csrfToken: RequestHandler = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (isAdminPath(req.path) || res.locals.isAdmin) {
      res.locals.csrfToken = ensureCsrfToken(req, res)
    }
  } else if (isAdminPath(req.path)) {
    const existing = cookieValue(req, csrfCookieName)
    if (isValidCsrfToken(existing)) {
      res.locals.csrfToken = existing
    }
  }
  next()
}

/** Verifies the double-submit signed CSRF token from `_csrf` body field or `x-csrf-token` header. */
export const requireCsrf: RequestHandler = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next()
    return
  }

  const cookieToken = cookieValue(req, csrfCookieName)
  const submittedToken = stringValue(req.body?._csrf) || stringValue(req.get('x-csrf-token'))

  if (
    !isValidCsrfToken(cookieToken) ||
    !isValidCsrfToken(submittedToken) ||
    !secureEquals(cookieToken, submittedToken)
  ) {
    res.status(403).send('Mã xác thực CSRF không hợp lệ.')
    return
  }

  next()
}
