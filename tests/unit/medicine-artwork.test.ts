import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MEDICINE_PLACEHOLDER,
  getCategoryIllustration,
  resolveMedicineArtwork,
} from '../../src/helpers/medicine-artwork.js'

describe('medicine artwork resolver', () => {
  it('maps all 8 therapeutic categories to dedicated editorial SVG illustrations', () => {
    expect(getCategoryIllustration('Giảm đau · Hạ sốt')).toBe('/illustrations/analgesic.svg')
    expect(getCategoryIllustration('Giảm đau · Kháng viêm')).toBe('/illustrations/antiinflammatory.svg')
    expect(getCategoryIllustration('Kháng sinh kê đơn')).toBe('/illustrations/antibiotic.svg')
    expect(getCategoryIllustration('Tiêu hóa')).toBe('/illustrations/digestive.svg')
    expect(getCategoryIllustration('Dị ứng · Hô hấp')).toBe('/illustrations/respiratory.svg')
    expect(getCategoryIllustration('Tim mạch · Huyết áp')).toBe('/illustrations/cardio.svg')
    expect(getCategoryIllustration('Vitamin · Khoáng chất')).toBe('/illustrations/vitamin.svg')
    expect(getCategoryIllustration('Da liễu · Nội tiết')).toBe('/illustrations/endocrine.svg')
  })

  it('handles unaccented variants, legacy categories, and unknown fallback cleanly', () => {
    expect(getCategoryIllustration('Dị ứng')).toBe('/illustrations/respiratory.svg')
    expect(getCategoryIllustration('Tiểu đường · Kê đơn')).toBe('/illustrations/endocrine.svg')
    expect(getCategoryIllustration('giam dau khang viem')).toBe('/illustrations/antiinflammatory.svg')
    expect(getCategoryIllustration('Kiểm thử')).toBe(DEFAULT_MEDICINE_PLACEHOLDER)
    expect(getCategoryIllustration('')).toBe(DEFAULT_MEDICINE_PLACEHOLDER)
    expect(getCategoryIllustration(null)).toBe(DEFAULT_MEDICINE_PLACEHOLDER)
  })

  it('prioritizes uploaded image_url over category illustrations', () => {
    expect(
      resolveMedicineArtwork({
        image_url: 'https://cdn.example/medicines/abc.jpg',
        category: 'Giảm đau · Hạ sốt',
      }),
    ).toBe('https://cdn.example/medicines/abc.jpg')

    expect(
      resolveMedicineArtwork({
        image_url: null,
        category: 'Tim mạch · Huyết áp',
      }),
    ).toBe('/illustrations/cardio.svg')
  })
})
