import type { Request, Response } from 'express'
import { adminCookieName } from '../config/auth.js'
import { config } from '../config/env.js'
import { stringValue } from '../helpers/string.js'
import { authenticateAdmin } from '../services/auth.service.js'

export function loginForm(req: Request, res: Response) {
  if (res.locals.isAdmin) return res.redirect('/admin')
  res.render('admin/login', {
    title: 'Đăng nhập quản trị | Kusuriso',
    hasError: stringValue(req.query.error) === '1',
  })
}

export function login(req: Request, res: Response) {
  const token = authenticateAdmin(stringValue(req.body.username), stringValue(req.body.password))
  if (!token) return res.redirect('/admin/login?error=1')
  res.cookie(adminCookieName, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.jwt.cookieSecure,
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  })
  res.redirect('/admin')
}

export function logout(_req: Request, res: Response) {
  res.clearCookie(adminCookieName, { httpOnly: true, sameSite: 'strict', path: '/' })
  res.redirect('/')
}
