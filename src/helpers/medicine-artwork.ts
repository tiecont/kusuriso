export const DEFAULT_MEDICINE_PLACEHOLDER = '/medicine-placeholder.svg'

const CATEGORY_ILLUSTRATION_RULES: Array<[RegExp, string]> = [
  [/khang viem|nsaid/, '/illustrations/antiinflammatory.svg'],
  [/giam dau|ha sot/, '/illustrations/analgesic.svg'],
  [/khang sinh|nhiem khuan/, '/illustrations/antibiotic.svg'],
  [/tieu hoa|da day|ruot/, '/illustrations/digestive.svg'],
  [/di ung|ho hap|histamine/, '/illustrations/respiratory.svg'],
  [/tim mach|huyet ap|mo mau/, '/illustrations/cardio.svg'],
  [/vitamin|khoang chat/, '/illustrations/vitamin.svg'],
  [/da lieu|noi tiet|tieu duong|dai thao duong|tuyen giap/, '/illustrations/endocrine.svg'],
]

function normalizeCategory(category: string): string {
  return category
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
}

/** Resolve the category-specific illustration path, or fallback placeholder for unknown categories. */
export function getCategoryIllustration(category?: string | null): string {
  if (!category) return DEFAULT_MEDICINE_PLACEHOLDER
  const normalized = normalizeCategory(category)
  if (!normalized) return DEFAULT_MEDICINE_PLACEHOLDER

  for (const [pattern, illustrationPath] of CATEGORY_ILLUSTRATION_RULES) {
    if (pattern.test(normalized)) return illustrationPath
  }
  return DEFAULT_MEDICINE_PLACEHOLDER
}

/** Resolve the display artwork URL: uploaded image first, then category illustration, then placeholder. */
export function resolveMedicineArtwork(medicine: { image_url?: string | null; category?: string | null }): string {
  const uploadedUrl = typeof medicine.image_url === 'string' ? medicine.image_url.trim() : ''
  if (uploadedUrl) return uploadedUrl
  return getCategoryIllustration(medicine.category)
}
