import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { stringValue } from '../helpers/string.js'

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) =>
    `${ipKeyGenerator(req.ip ?? '')}:${stringValue(req.body?.username).toLowerCase().slice(0, 80)}`,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode === 302 && res.getHeader('Location') === '/admin',
  message: 'Đăng nhập quá nhiều lần. Vui lòng thử lại sau.',
})

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
})
