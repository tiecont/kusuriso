import type { Request, Response } from 'express'
import { parsePageNumber } from '../helpers/request.js'
import { stringValue } from '../helpers/string.js'
import { toLegacyMedicine, toPublicMedicine } from '../mappers/medicine.mapper.js'
import { getMedicineBySlug, getMedicinesBySlugs, searchMedicines } from '../services/medicine.service.js'

export async function search(req: Request, res: Response) {
  const query = stringValue(req.query.q).trim()
  if (query.length > 120) return res.status(400).json({ error: 'Từ khóa tối đa 120 ký tự.' })
  const limit = parsePageNumber(req.query.limit, 30, 50)
  const offset = parsePageNumber(req.query.offset, 0, 10000)
  if (limit === null || limit === 0 || offset === null)
    return res.status(400).json({ error: 'Phân trang không hợp lệ.' })
  const medicines = await searchMedicines(query, stringValue(req.query.category), limit, offset)
  res.json(medicines.map(req.path.startsWith('/api/v1/') ? toPublicMedicine : toLegacyMedicine))
}

export async function bySlugs(req: Request, res: Response) {
  const slugs = stringValue(req.query.slugs).split(',').filter(Boolean).slice(0, 50)
  res.json(
    (await getMedicinesBySlugs(slugs)).map(req.path.startsWith('/api/v1/') ? toPublicMedicine : toLegacyMedicine),
  )
}

export async function detail(req: Request, res: Response) {
  const medicine = await getMedicineBySlug(stringValue(req.params.slug))
  if (!medicine) return res.status(404).json({ error: 'Không tìm thấy thuốc.' })
  res.json(req.path.startsWith('/api/v1/') ? toPublicMedicine(medicine) : toLegacyMedicine(medicine))
}
