import type { RequestHandler } from 'express'
import { config } from '../config/env.js'

export const requireSameOrigin: RequestHandler = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()
  const origin = req.get('origin')
  try {
    if (origin) {
      const parsed = new URL(origin)
      const expectedProtocol = config.jwt.cookieSecure ? 'https:' : `${req.protocol}:`
      if (parsed.host === req.get('host') && parsed.protocol === expectedProtocol) return next()
    }
  } catch {
    /* Invalid origins are rejected below. */
  }
  res.status(403).send('Nguồn yêu cầu không hợp lệ.')
}
