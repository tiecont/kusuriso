import { Router } from 'express'
import { health, readiness } from '../controllers/health.controller.js'

const router = Router()
router.get('/healthz', health)
router.get('/readyz', readiness)
export default router
