import type { RequestHandler } from 'express'
import { adminCookieName } from '../config/auth.js'
import { cookieValue } from '../helpers/request.js'
import { verifyAdminToken } from '../services/auth.service.js'

export const adminSession: RequestHandler = (req, res, next) => {
  res.locals.isAdmin = verifyAdminToken(cookieValue(req, adminCookieName))
  next()
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (!res.locals.isAdmin) {
    res.redirect('/admin/login')
    return
  }
  next()
}
