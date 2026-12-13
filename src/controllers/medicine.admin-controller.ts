import type { Request, Response } from 'express'
import { buildMedicinesCsv } from '../helpers/csv.js'
import { stringValue } from '../helpers/string.js'
import { emptyMedicine, medicineInput } from '../mappers/medicine.mapper.js'
import type { MedicineInput } from '../models/medicine.model.js'
import {
  createMedicine,
  deleteMedicine,
  getCategories,
  getMedicineById,
  listMedicines,
  MedicineValidationError,
  updateMedicine,
} from '../services/medicine.service.js'
import { isMedicineId } from '../validators/medicine.validator.js'

export async function index(req: Request, res: Response) {
  const medicines = await listMedicines()
  const stats = {
    total: medicines.length,
    categoriesCount: new Set(medicines.map((medicine) => medicine.category)).size,
    featuredCount: medicines.filter((medicine) => medicine.featured).length,
    demoCount: medicines.filter((medicine) => medicine.is_demo).length,
  }
  res.render('admin/index', {
    title: 'Quản trị thư viện | Kusuriso',
    medicines,
    stats,
    notice: noticeText(stringValue(req.query.status)),
  })
}

export async function exportCsv(_req: Request, res: Response) {
  const medicines = await listMedicines()
  const csv = buildMedicinesCsv(medicines)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="kusuriso-medicines.csv"')
  res.setHeader('Cache-Control', 'no-store')
  res.send(csv)
}

export async function newForm(_req: Request, res: Response) {
  res.render('admin/form', {
    title: 'Thêm thuốc | Kusuriso',
    medicine: emptyMedicine(),
    categories: await getCategories(),
    isEditing: false,
    error: '',
  })
}

export async function create(req: Request, res: Response) {
  const input = medicineInput(req.body)
  try {
    await createMedicine(input, req.file?.buffer)
    res.redirect('/admin?status=created')
  } catch (error) {
    if (error instanceof MedicineValidationError) return renderFormError(res, error.input, false, error.message)
    throw error
  }
}

export async function editForm(req: Request, res: Response) {
  const id = stringValue(req.params.id)
  if (!isMedicineId(id)) return res.status(400).send('ID thuốc không hợp lệ.')
  const medicine = await getMedicineById(id)
  if (!medicine) return res.status(404).render('not-found', { title: 'Không tìm thấy thuốc | Kusuriso' })
  res.render('admin/form', {
    title: `Sửa ${medicine.name} | Kusuriso`,
    medicine,
    categories: await getCategories(),
    isEditing: true,
    error: '',
  })
}

export async function update(req: Request, res: Response) {
  const id = stringValue(req.params.id)
  if (!isMedicineId(id)) return res.status(400).send('ID thuốc không hợp lệ.')
  const input = medicineInput(req.body)
  try {
    const updated = await updateMedicine(id, input, req.file?.buffer)
    if (!updated) return res.status(404).render('not-found', { title: 'Không tìm thấy thuốc | Kusuriso' })
    res.redirect('/admin?status=saved')
  } catch (error) {
    if (error instanceof MedicineValidationError) return renderFormError(res, error.input, true, error.message, id)
    throw error
  }
}

export async function remove(req: Request, res: Response) {
  const id = stringValue(req.params.id)
  if (!isMedicineId(id)) return res.status(400).send('ID thuốc không hợp lệ.')
  const deleted = await deleteMedicine(id)
  if (!deleted) return res.status(404).render('not-found', { title: 'Không tìm thấy thuốc | Kusuriso' })
  res.redirect('/admin?status=deleted')
}

async function renderFormError(
  res: Response,
  medicine: MedicineInput,
  isEditing: boolean,
  error: string,
  id?: string,
): Promise<void> {
  res.status(400).render('admin/form', {
    title: isEditing ? 'Sửa thông tin thuốc | Kusuriso' : 'Thêm thuốc | Kusuriso',
    medicine: { ...medicine, id },
    categories: await getCategories(),
    isEditing,
    error,
  })
}

function noticeText(status: string): string {
  const notices: Record<string, string> = {
    created: 'Đã thêm thuốc vào thư viện.',
    saved: 'Đã lưu thay đổi.',
    deleted: 'Đã xóa thuốc khỏi thư viện.',
  }
  return notices[status] ?? ''
}
