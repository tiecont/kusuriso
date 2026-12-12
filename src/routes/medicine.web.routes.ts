import { Router } from 'express'
import { detail, index } from '../controllers/medicine.web-controller.js'

const router = Router()
router.get('/', index)
router.get('/thuoc/:slug', detail)
export default router
