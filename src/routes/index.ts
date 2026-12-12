import { Router } from 'express'
import { adminSession, requireAdmin } from '../middlewares/auth.middleware.js'
import { csrfToken } from '../middlewares/csrf.middleware.js'
import { requireSameOrigin } from '../middlewares/origin.middleware.js'
import { apiLimiter } from '../middlewares/rate-limit.middleware.js'
import authRoutes from './auth.routes.js'
import healthRoutes from './health.routes.js'
import adminRoutes from './medicine.admin.routes.js'
import apiRoutes from './medicine.api.routes.js'
import webRoutes from './medicine.web.routes.js'

const router = Router()
router.use(adminSession)
router.use(csrfToken)
router.use('/api', apiLimiter)
router.use('/admin', requireSameOrigin, authRoutes, requireAdmin, adminRoutes)
router.use(webRoutes)
router.use(apiRoutes)
router.use(healthRoutes)
export default router
