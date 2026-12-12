import { describe, expect, it } from 'vitest'
import type { MedicineInput } from '../../src/models/medicine.model.js'
import { isMedicineId, validateMedicine } from '../../src/validators/medicine.validator.js'

const validInput: MedicineInput = {
  name: 'Paracetamol',
  generic_name: 'Acetaminophen',
  brands: ['Panadol', 'Efferalgan'],
  category: 'Giảm đau - Hạ sốt',
  summary: 'Giảm đau nhẹ đến vừa và hạ sốt.',
  description: 'Thuốc giảm đau hạ sốt phổ biến.',
  uses: 'Hạ sốt, giảm đau đầu, đau cơ.',
  directions: 'Uống theo hướng dẫn của bác sĩ hoặc nhãn thuốc.',
  side_effects: 'Hiếm gặp phản ứng dị ứng da.',
  warnings: 'Không vượt quá tổng liều tối đa trong 24 giờ.',
  image_url: null,
  featured: false,
}

describe('medicine validator', () => {
  it('validates UUID v1-v8 identifiers', () => {
    expect(isMedicineId('11111111-1111-4111-8111-111111111111')).toBe(true)
    expect(isMedicineId('0191A2B3-C4D5-7E6F-9A0B-1C2D3E4F5A6B')).toBe(true)
    expect(isMedicineId('')).toBe(false)
    expect(isMedicineId('not-a-uuid')).toBe(false)
    expect(isMedicineId('00000000-0000-0000-0000-000000000000')).toBe(false)
    expect(isMedicineId('11111111-1111-4111-0111-111111111111')).toBe(false)
  })

  it('accepts valid medicine input up to maximum field lengths', () => {
    expect(validateMedicine(validInput)).toBe('')
    expect(
      validateMedicine({
        ...validInput,
        name: 'a'.repeat(120),
        summary: 'b'.repeat(280),
        category: 'c'.repeat(80),
      }),
    ).toBe('')
  })

  it.each(['name', 'category', 'summary'] as const)('requires core field %s', (field) => {
    expect(validateMedicine({ ...validInput, [field]: '' })).toBe(
      'Vui lòng điền tên thuốc, nhóm thuốc và phần giới thiệu ngắn.',
    )
  })

  it.each(['description', 'uses', 'directions', 'side_effects', 'warnings'] as const)(
    'requires information and safety field %s',
    (field) => {
      expect(validateMedicine({ ...validInput, [field]: '' })).toBe(
        'Vui lòng hoàn thiện các mục thông tin và lưu ý an toàn.',
      )
    },
  )

  it.each([{ name: 'a'.repeat(121) }, { summary: 'b'.repeat(281) }, { category: 'c'.repeat(81) }])(
    'rejects oversized fields %o',
    (override) => {
      expect(validateMedicine({ ...validInput, ...override })).toBe(
        'Tên, nhóm thuốc hoặc phần giới thiệu đang vượt quá độ dài cho phép.',
      )
    },
  )
})
