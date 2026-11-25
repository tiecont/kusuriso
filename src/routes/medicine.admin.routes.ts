import { Router } from 'express'
import { create, editForm, index, newForm, remove, update } from '../controllers/medicine.admin-controller.js'
import { upload } from '../middlewares/upload.middleware.js'

const router = Router()
router.get('/', index)
router.get('/new', newForm)
router.post('/new', upload.single('image'), create)
router.get('/:id/edit', editForm)
router.post('/:id', upload.single('image'), update)
router.post('/:id/delete', remove)
export default router
