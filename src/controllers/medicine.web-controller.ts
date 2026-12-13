import type { Request, Response } from 'express'
import { stringValue } from '../helpers/string.js'
import { findRelatedByCategory, getMedicineBySlug, getMedicineCatalog } from '../services/medicine.service.js'

export async function index(req: Request, res: Response) {
  const query = stringValue(req.query.q).trim().slice(0, 120)
  const category = stringValue(req.query.category)
  const page = Math.min(Math.max(Number.parseInt(stringValue(req.query.page), 10) || 1, 1), 334)
  const catalog = await getMedicineCatalog(query, category, page)
  res.render('medicines/index', {
    title: 'Tra cứu thuốc | Kusuriso',
    ...catalog,
    query,
    selectedCategory: category,
    page,
    pageType: 'home',
  })
}

export async function detail(req: Request, res: Response) {
  const medicine = await getMedicineBySlug(stringValue(req.params.slug))
  if (!medicine) return res.status(404).render('not-found', { title: 'Không tìm thấy thuốc | Kusuriso' })
  const relatedMedicines = await findRelatedByCategory(medicine.category, medicine.slug, 3)
  res.render('medicines/detail', {
    title: `${medicine.name} | Kusuriso`,
    medicine,
    relatedMedicines,
    recentMedicine: medicine,
    pageType: 'detail',
  })
}
