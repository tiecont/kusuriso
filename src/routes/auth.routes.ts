import { Router } from 'express'
import { login, loginForm, logout } from '../controllers/auth.controller.js'
import { requireAdmin } from '../middlewares/auth.middleware.js'
import { requireCsrf } from '../middlewares/csrf.middleware.js'
import { loginLimiter } from '../middlewares/rate-limit.middleware.js'

const router = Router()
router.get('/login', loginForm)
router.post('/login', requireCsrf, loginLimiter, login)
router.post('/logout', requireCsrf, requireAdmin, logout)
export default router
