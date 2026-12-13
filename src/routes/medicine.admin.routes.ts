import { Router } from 'express'
import {
  create,
  editForm,
  exportCsv,
  index,
  newForm,
  remove,
  update,
} from '../controllers/medicine.admin-controller.js'
import { requireCsrf } from '../middlewares/csrf.middleware.js'
import { upload } from '../middlewares/upload.middleware.js'

const router = Router()
router.get('/', index)
router.get('/export.csv', exportCsv)
router.get('/new', newForm)
router.post('/new', upload.single('image'), requireCsrf, create)
router.get('/:id/edit', editForm)
router.post('/:id', upload.single('image'), requireCsrf, update)
router.post('/:id/delete', requireCsrf, remove)
export default router
