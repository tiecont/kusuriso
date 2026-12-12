import { Router } from 'express'
import { health, readiness } from '../controllers/health.controller.js'

const router = Router()
router.get(['/healthz', '/health/live'], health)
router.get(['/readyz', '/health/ready'], readiness)
export default router
