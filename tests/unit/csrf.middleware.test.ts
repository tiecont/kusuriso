import type { Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/config/env.js', () => ({
  config: {
    jwt: {
      secret: 'test-csrf-secret-with-more-than-thirty-two-characters',
      cookieSecure: false,
    },
  },
}))

const { createCsrfToken, csrfCookieName, csrfToken, isValidCsrfToken, requireCsrf } =
  await import('../../src/middlewares/csrf.middleware.js')

function mockResponse() {
  const cookies: Array<{ name: string; value: string }> = []
  const response = {
    locals: {} as Record<string, unknown>,
    statusCode: 200,
    body: undefined as unknown,
    cookie(name: string, value: string) {
      cookies.push({ name, value })
      return response
    },
    status(code: number) {
      response.statusCode = code
      return response
    },
    send(payload: unknown) {
      response.body = payload
      return response
    },
  }
  return { response: response as unknown as Response & { statusCode: number; body: unknown }, cookies }
}

function mockRequest(overrides: Partial<Request> & { headers?: Record<string, string> } = {}): Request {
  const headers = overrides.headers ?? {}
  return {
    method: 'GET',
    path: '/',
    body: {},
    ...overrides,
    headers,
    get(name: string) {
      return headers[name.toLowerCase()]
    },
  } as unknown as Request
}

describe('csrf middleware', () => {
  it('creates and validates HMAC-signed CSRF tokens', () => {
    const token = createCsrfToken()
    expect(isValidCsrfToken(token)).toBe(true)
    expect(isValidCsrfToken(undefined)).toBe(false)
    expect(isValidCsrfToken('invalid')).toBe(false)
    expect(isValidCsrfToken(`${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`)).toBe(false)
  })

  it('issues CSRF cookie and exposes res.locals.csrfToken on admin GET forms and authenticated pages', () => {
    const { response: loginRes, cookies: loginCookies } = mockResponse()
    const next = vi.fn()

    csrfToken(mockRequest({ method: 'GET', path: '/admin/login' }), loginRes, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(loginCookies).toHaveLength(1)
    expect(loginCookies[0]?.name).toBe(csrfCookieName)
    expect(loginRes.locals.csrfToken).toBe(loginCookies[0]?.value)
    expect(isValidCsrfToken(String(loginRes.locals.csrfToken))).toBe(true)

    // Reuses valid cookie instead of rotating on every GET
    const { response: adminRes, cookies: adminCookies } = mockResponse()
    csrfToken(
      mockRequest({
        method: 'GET',
        path: '/admin',
        headers: { cookie: `${csrfCookieName}=${encodeURIComponent(loginCookies[0]!.value)}` },
      }),
      adminRes,
      next,
    )
    expect(adminCookies).toHaveLength(0)
    expect(adminRes.locals.csrfToken).toBe(loginCookies[0]?.value)

    // Anonymous public GET does not receive a CSRF cookie
    const { response: publicRes, cookies: publicCookies } = mockResponse()
    csrfToken(mockRequest({ method: 'GET', path: '/' }), publicRes, next)
    expect(publicCookies).toHaveLength(0)
    expect(publicRes.locals.csrfToken).toBeUndefined()

    // Logged-in admin public GET receives csrfToken for the header logout form
    const { response: loggedInPublicRes, cookies: loggedInCookies } = mockResponse()
    loggedInPublicRes.locals.isAdmin = true
    csrfToken(mockRequest({ method: 'GET', path: '/' }), loggedInPublicRes, next)
    expect(loggedInCookies).toHaveLength(1)
    expect(isValidCsrfToken(String(loggedInPublicRes.locals.csrfToken))).toBe(true)
  })

  it('allows POST with matching _csrf body field or x-csrf-token header', () => {
    const token = createCsrfToken()
    const cookieHeader = `${csrfCookieName}=${encodeURIComponent(token)}`

    const bodyNext = vi.fn()
    const { response: bodyRes } = mockResponse()
    requireCsrf(
      mockRequest({ method: 'POST', path: '/admin/new', body: { _csrf: token }, headers: { cookie: cookieHeader } }),
      bodyRes,
      bodyNext,
    )
    expect(bodyNext).toHaveBeenCalledTimes(1)

    const headerNext = vi.fn()
    const { response: headerRes } = mockResponse()
    requireCsrf(
      mockRequest({
        method: 'POST',
        path: '/admin/new',
        body: {},
        headers: { cookie: cookieHeader, 'x-csrf-token': token },
      }),
      headerRes,
      headerNext,
    )
    expect(headerNext).toHaveBeenCalledTimes(1)
  })

  it('rejects POST with missing, mismatched, or forged CSRF tokens with 403', () => {
    const token = createCsrfToken()
    const otherToken = createCsrfToken()
    const cookieHeader = `${csrfCookieName}=${encodeURIComponent(token)}`

    for (const req of [
      mockRequest({ method: 'POST', path: '/admin/login', body: {}, headers: {} }),
      mockRequest({ method: 'POST', path: '/admin/login', body: {}, headers: { cookie: cookieHeader } }),
      mockRequest({
        method: 'POST',
        path: '/admin/login',
        body: { _csrf: otherToken },
        headers: { cookie: cookieHeader },
      }),
      mockRequest({
        method: 'POST',
        path: '/admin/login',
        body: { _csrf: ['a', 'b'] },
        headers: { cookie: cookieHeader },
      }),
      mockRequest({
        method: 'POST',
        path: '/admin/login',
        body: { _csrf: 'forged.token' },
        headers: { cookie: `${csrfCookieName}=forged.token` },
      }),
    ]) {
      const next = vi.fn()
      const { response } = mockResponse()
      requireCsrf(req, response, next)
      expect(next).not.toHaveBeenCalled()
      expect(response.statusCode).toBe(403)
    }
  })
})
