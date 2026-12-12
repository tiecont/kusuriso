import express from 'express'
import multer from 'multer'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mockedConfig = vi.hoisted(() => ({
  nodeEnv: 'test',
  jwt: {
    secret: 'test-middleware-secret-with-more-than-thirty-two-characters',
    cookieSecure: false,
  },
}))

const mockedAuth = vi.hoisted(() => ({
  verifyAdminToken: vi.fn(),
}))

vi.mock('../../src/config/env.js', () => ({
  config: mockedConfig,
}))

vi.mock('../../src/services/auth.service.js', () => mockedAuth)

const { apiLimiter, loginLimiter } = await import('../../src/middlewares/rate-limit.middleware.js')
const { requireSameOrigin } = await import('../../src/middlewares/origin.middleware.js')
const { adminSession, requireAdmin } = await import('../../src/middlewares/auth.middleware.js')
const { uploadError } = await import('../../src/middlewares/error.middleware.js')

afterEach(() => {
  mockedConfig.jwt.cookieSecure = false
  vi.resetAllMocks()
})

describe('rate limit middlewares (429)', () => {
  it('enforces loginLimiter after 8 failed attempts per IP+username and skips successful redirects', async () => {
    const app = express()
    app.set('trust proxy', 1)
    app.use(express.urlencoded({ extended: false }))
    app.post('/admin/login', loginLimiter, (req, res) => {
      if (req.body.password === 'correct-password') {
        return res.redirect('/admin')
      }
      return res.redirect('/admin/login?error=1')
    })

    // Successful logins do not consume the failure quota
    for (let i = 0; i < 10; i += 1) {
      const ok = await request(app)
        .post('/admin/login')
        .set('X-Forwarded-For', '198.51.100.1')
        .type('form')
        .send({ username: 'admin', password: 'correct-password' })
      expect(ok.status).toBe(302)
      expect(ok.headers.location).toBe('/admin')
    }

    // 8 failed attempts succeed with 302 redirect to ?error=1, 9th returns 429
    for (let i = 0; i < 8; i += 1) {
      const fail = await request(app)
        .post('/admin/login')
        .set('X-Forwarded-For', '198.51.100.1')
        .type('form')
        .send({ username: 'admin', password: 'wrong' })
      expect(fail.status).toBe(302)
      expect(fail.headers.location).toBe('/admin/login?error=1')
    }

    const blocked = await request(app)
      .post('/admin/login')
      .set('X-Forwarded-For', '198.51.100.1')
      .type('form')
      .send({ username: 'admin', password: 'wrong' })
    expect(blocked.status).toBe(429)
    expect(blocked.text).toBe('Đăng nhập quá nhiều lần. Vui lòng thử lại sau.')

    // Different username has its own rate limit key
    const otherUser = await request(app)
      .post('/admin/login')
      .set('X-Forwarded-For', '198.51.100.1')
      .type('form')
      .send({ username: 'another-user', password: 'wrong' })
    expect(otherUser.status).toBe(302)
  })

  it('enforces apiLimiter after 120 requests and sets draft-8 RateLimit headers', async () => {
    const app = express()
    app.set('trust proxy', 1)
    app.use('/api', apiLimiter)
    app.get('/api/medicines', (_req, res) => {
      res.json([])
    })

    for (let i = 0; i < 120; i += 1) {
      const res = await request(app).get('/api/medicines').set('X-Forwarded-For', '198.51.100.2')
      expect(res.status).toBe(200)
      if (i === 0) {
        expect(res.headers['ratelimit-policy']).toContain('120')
        expect(res.headers.ratelimit).toContain('r=119')
      }
    }

    const blocked = await request(app).get('/api/medicines').set('X-Forwarded-For', '198.51.100.2')
    expect(blocked.status).toBe(429)
    expect(blocked.headers['retry-after']).toBeDefined()
  })
})

describe('origin middleware (403)', () => {
  function createOriginApp() {
    const app = express()
    app.use(requireSameOrigin)
    app.get('/admin', (_req, res) => res.sendStatus(200))
    app.post('/admin/new', (_req, res) => res.sendStatus(200))
    return app
  }

  it('allows safe methods without Origin and enforces same-origin on POST', async () => {
    const app = createOriginApp()

    expect((await request(app).get('/admin')).status).toBe(200)
    expect((await request(app).post('/admin/new').set('Host', 'localhost')).status).toBe(403)
    expect((await request(app).post('/admin/new').set('Host', 'localhost').set('Origin', 'not-a-url')).status).toBe(403)
    expect(
      (await request(app).post('/admin/new').set('Host', 'localhost').set('Origin', 'https://evil.example')).status,
    ).toBe(403)
    expect(
      (await request(app).post('/admin/new').set('Host', 'localhost').set('Origin', 'http://localhost')).status,
    ).toBe(200)
  })

  it('requires https Origin when cookieSecure is enabled', async () => {
    mockedConfig.jwt.cookieSecure = true
    const app = createOriginApp()

    const httpAttempt = await request(app)
      .post('/admin/new')
      .set('Host', 'kusuriso.example')
      .set('Origin', 'http://kusuriso.example')
    expect(httpAttempt.status).toBe(403)
    expect(httpAttempt.text).toBe('Nguồn yêu cầu không hợp lệ.')

    const httpsAttempt = await request(app)
      .post('/admin/new')
      .set('Host', 'kusuriso.example')
      .set('Origin', 'https://kusuriso.example')
    expect(httpsAttempt.status).toBe(200)
  })
})

describe('auth middleware', () => {
  it('redirects unauthenticated admin requests to /admin/login and allows verified sessions', async () => {
    const app = express()
    app.use(adminSession)
    app.get('/admin', requireAdmin, (_req, res) => {
      res.status(200).send('ok')
    })

    mockedAuth.verifyAdminToken.mockReturnValue(false)
    const unauth = await request(app).get('/admin')
    expect(unauth.status).toBe(302)
    expect(unauth.headers.location).toBe('/admin/login')

    mockedAuth.verifyAdminToken.mockReturnValue(true)
    const auth = await request(app).get('/admin').set('Cookie', 'kusuriso_admin=valid.jwt.token')
    expect(auth.status).toBe(200)
    expect(auth.text).toBe('ok')
    expect(mockedAuth.verifyAdminToken).toHaveBeenCalledWith('valid.jwt.token')
  })
})

describe('uploadError middleware (400 JSON vs SSR)', () => {
  function createUploadErrorApp(errorToThrow: Error) {
    const app = express()
    app.use((_req, res, next) => {
      res.locals.requestId = 'req-upload-400'
      next()
    })
    app.post(['/api/upload', '/admin/upload'], () => {
      throw errorToThrow
    })
    app.use(uploadError)
    app.use(((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).send(err.message)
    }) as express.ErrorRequestHandler)
    return app
  }

  it('formats Multer LIMIT_FILE_SIZE and ImageError as JSON on /api/* and text on SSR routes', async () => {
    const sizeApp = createUploadErrorApp(new multer.MulterError('LIMIT_FILE_SIZE'))
    const apiSize = await request(sizeApp).post('/api/upload')
    expect(apiSize.status).toBe(400)
    expect(apiSize.body).toEqual({ error: 'Ảnh tải lên tối đa 4 MB.', requestId: 'req-upload-400' })
    const ssrSize = await request(sizeApp).post('/admin/upload')
    expect(ssrSize.status).toBe(400)
    expect(ssrSize.text).toBe('Ảnh tải lên tối đa 4 MB.')

    const otherMulterApp = createUploadErrorApp(new multer.MulterError('LIMIT_UNEXPECTED_FILE'))
    expect((await request(otherMulterApp).post('/api/upload')).body).toEqual({
      error: 'Không thể nhận tệp ảnh này.',
      requestId: 'req-upload-400',
    })
    expect((await request(otherMulterApp).post('/admin/upload')).text).toBe('Không thể nhận tệp ảnh này.')

    const imageErrApp = createUploadErrorApp(new Error('Vui lòng chọn ảnh JPG, PNG hoặc WebP.'))
    expect((await request(imageErrApp).post('/api/upload')).body).toEqual({
      error: 'Vui lòng chọn ảnh JPG, PNG hoặc WebP.',
      requestId: 'req-upload-400',
    })
    expect((await request(imageErrApp).post('/admin/upload')).text).toBe('Vui lòng chọn ảnh JPG, PNG hoặc WebP.')

    const nonUploadApp = createUploadErrorApp(new Error('unexpected failure'))
    expect((await request(nonUploadApp).post('/admin/upload')).status).toBe(500)
  })
})
