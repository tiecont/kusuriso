import { Router } from 'express'
import { bySlugs, detail, search } from '../controllers/medicine.api-controller.js'

const router = Router()
router.get(['/api/medicines', '/api/v1/medicines'], search)
router.get(['/api/medicines/by-slug', '/api/v1/medicines/by-slug'], bySlugs)
router.get(['/api/medicines/:slug', '/api/v1/medicines/:slug'], detail)
export default router
