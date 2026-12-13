import { isImageError } from '../helpers/image-error.js'
import type { Medicine, MedicineInput } from '../models/medicine.model.js'
import * as medicines from '../repositories/medicine.repository.js'
import { validateMedicine } from '../validators/medicine.validator.js'
import { removeMedicineImage, saveMedicineImage } from './image-storage.service.js'

export class MedicineValidationError extends Error {
  constructor(
    message: string,
    readonly input: MedicineInput,
  ) {
    super(message)
    this.name = 'MedicineValidationError'
  }
}

export async function searchMedicines(query = '', category = '', limit = 30, offset = 0): Promise<Medicine[]> {
  return medicines.searchMedicines(query, category, limit, offset)
}

export async function getMedicineCatalog(query: string, category: string, page: number) {
  const [results, categories] = await Promise.all([
    medicines.searchMedicines(query, category, 31, (page - 1) * 30),
    medicines.getCategories(),
  ])
  return { medicines: results.slice(0, 30), categories, hasNextPage: results.length > 30 }
}

export async function listMedicines(): Promise<Medicine[]> {
  return medicines.listMedicines()
}

export async function getCategories(): Promise<string[]> {
  return medicines.getCategories()
}

export async function getMedicineBySlug(slug: string): Promise<Medicine | undefined> {
  return medicines.getMedicineBySlug(slug)
}

export async function findRelatedByCategory(category: string, excludeSlug: string, limit = 3): Promise<Medicine[]> {
  return medicines.findRelatedByCategory(category, excludeSlug, limit)
}

export async function getMedicinesBySlugs(slugs: string[]): Promise<Medicine[]> {
  return medicines.getMedicinesBySlugs(slugs)
}

export async function getMedicineById(id: string): Promise<Medicine | undefined> {
  return medicines.getMedicineById(id)
}

export async function createMedicine(input: MedicineInput, image?: Buffer): Promise<Medicine> {
  const error = validateMedicine(input)
  if (error) throw new MedicineValidationError(error, input)

  let imageUrl: string | null = null
  try {
    if (image) imageUrl = await saveMedicineImage(image)
    return await medicines.createMedicine({ ...input, image_url: imageUrl })
  } catch (error) {
    await removeMedicineImage(imageUrl)
    if (isImageError(error)) throw new MedicineValidationError(error.message, input)
    throw error
  }
}

export async function updateMedicine(id: string, input: MedicineInput, image?: Buffer): Promise<Medicine | undefined> {
  const existing = await medicines.getMedicineById(id)
  if (!existing) return undefined

  const formInput = { ...input, image_url: existing.image_url }
  const error = validateMedicine(formInput)
  if (error) throw new MedicineValidationError(error, formInput)

  let newImageUrl: string | null = null
  try {
    if (image) newImageUrl = await saveMedicineImage(image)
    const updated = await medicines.updateMedicine(id, {
      ...formInput,
      image_url: newImageUrl ?? existing.image_url,
    })
    if (!updated) {
      await removeMedicineImage(newImageUrl)
      return undefined
    }
    if (newImageUrl && existing.image_url !== newImageUrl) await removeMedicineImage(existing.image_url)
    return updated
  } catch (error) {
    await removeMedicineImage(newImageUrl)
    if (isImageError(error)) throw new MedicineValidationError(error.message, formInput)
    throw error
  }
}

export async function deleteMedicine(id: string): Promise<Medicine | undefined> {
  const deleted = await medicines.deleteMedicine(id)
  if (deleted) await removeMedicineImage(deleted.image_url)
  return deleted
}
