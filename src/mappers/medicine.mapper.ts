import { stringValue } from '../helpers/string.js'
import type { Medicine, MedicineInput, PublicMedicine } from '../models/medicine.model.js'

export function toPublicMedicine(medicine: Medicine): PublicMedicine {
  return {
    slug: medicine.slug,
    name: medicine.name,
    genericName: medicine.generic_name,
    brands: medicine.brands,
    category: medicine.category,
    summary: medicine.summary,
    description: medicine.description,
    uses: medicine.uses,
    directions: medicine.directions,
    sideEffects: medicine.side_effects,
    warnings: medicine.warnings,
    imageUrl: medicine.image_url,
    featured: medicine.featured,
    isDemo: medicine.is_demo,
  }
}

export function toLegacyMedicine(medicine: Medicine): Record<string, unknown> {
  return {
    slug: medicine.slug,
    name: medicine.name,
    generic_name: medicine.generic_name,
    brands: medicine.brands,
    category: medicine.category,
    summary: medicine.summary,
    description: medicine.description,
    uses: medicine.uses,
    directions: medicine.directions,
    side_effects: medicine.side_effects,
    warnings: medicine.warnings,
    image_url: medicine.image_url,
    featured: medicine.featured,
    is_demo: medicine.is_demo,
  }
}

export function medicineInput(body: Record<string, unknown>, imageUrl: string | null = null): MedicineInput {
  const brands = stringValue(body.brands)
    .split(/[\n,;]+/)
    .map((brand) => brand.trim())
    .filter(Boolean)
    .slice(0, 12)

  return {
    slug: '',
    name: stringValue(body.name).trim(),
    generic_name: stringValue(body.generic_name).trim(),
    brands,
    category: stringValue(body.category).trim(),
    summary: stringValue(body.summary).trim(),
    description: stringValue(body.description).trim(),
    uses: stringValue(body.uses).trim(),
    directions: stringValue(body.directions).trim(),
    side_effects: stringValue(body.side_effects).trim(),
    warnings: stringValue(body.warnings).trim(),
    image_url: imageUrl,
    featured: body.featured === 'on',
  }
}

export function emptyMedicine(): Partial<Medicine> & { brands: string[] } {
  return {
    name: '',
    generic_name: '',
    brands: [],
    category: '',
    summary: '',
    description: '',
    uses: '',
    directions: '',
    side_effects: '',
    warnings: '',
    image_url: null,
    featured: false,
  }
}
