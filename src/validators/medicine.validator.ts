import type { MedicineInput } from '../models/medicine.model.js'

export function isMedicineId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

export function validateMedicine(medicine: MedicineInput): string {
  if (!medicine.name || !medicine.category || !medicine.summary) {
    return 'Vui lòng điền tên thuốc, nhóm thuốc và phần giới thiệu ngắn.'
  }
  if (!medicine.description || !medicine.uses || !medicine.directions || !medicine.side_effects || !medicine.warnings) {
    return 'Vui lòng hoàn thiện các mục thông tin và lưu ý an toàn.'
  }
  if (medicine.name.length > 120 || medicine.summary.length > 280 || medicine.category.length > 80) {
    return 'Tên, nhóm thuốc hoặc phần giới thiệu đang vượt quá độ dài cho phép.'
  }
  return ''
}
