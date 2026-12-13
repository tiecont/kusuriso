import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Medicine, MedicineInput } from '../../src/models/medicine.model.js'

const repository = vi.hoisted(() => ({
  searchMedicines: vi.fn(),
  listMedicines: vi.fn(),
  getCategories: vi.fn(),
  getMedicineBySlug: vi.fn(),
  findRelatedByCategory: vi.fn(),
  getMedicinesBySlugs: vi.fn(),
  getMedicineById: vi.fn(),
  createMedicine: vi.fn(),
  updateMedicine: vi.fn(),
  deleteMedicine: vi.fn(),
}))
const storage = vi.hoisted(() => ({ saveMedicineImage: vi.fn(), removeMedicineImage: vi.fn() }))
vi.mock('../../src/repositories/medicine.repository.js', () => repository)
vi.mock('../../src/services/image-storage.service.js', () => storage)

const {
  createMedicine,
  updateMedicine,
  deleteMedicine,
  findRelatedByCategory,
  getMedicineCatalog,
  MedicineValidationError,
} = await import('../../src/services/medicine.service.js')

const input: MedicineInput = {
  name: 'Test medicine',
  generic_name: 'Generic',
  brands: ['Brand'],
  category: 'Test',
  summary: 'Summary',
  description: 'Description',
  uses: 'Uses',
  directions: 'Directions',
  side_effects: 'Effects',
  warnings: 'Warnings',
  image_url: null,
  featured: false,
}
const existing: Medicine = {
  ...input,
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'test-medicine',
  image_url: 'http://storage.test/medicines/old.jpg',
  is_demo: false,
  created_at: new Date(),
  updated_at: new Date(),
}
const image = Buffer.from('image')
const newImageUrl = 'http://storage.test/medicines/new.jpg'

beforeEach(() => {
  vi.resetAllMocks()
  repository.getMedicineById.mockResolvedValue(existing)
  storage.saveMedicineImage.mockResolvedValue(newImageUrl)
})

describe('medicine service', () => {
  it('uses the extra catalog row only to indicate a next page', async () => {
    repository.searchMedicines.mockResolvedValue(Array.from({ length: 31 }, () => existing))
    repository.getCategories.mockResolvedValue(['Test'])
    const result = await getMedicineCatalog('query', 'Test', 2)
    expect(result.medicines).toHaveLength(30)
    expect(result.hasNextPage).toBe(true)
    expect(result.categories).toEqual(['Test'])
    expect(repository.searchMedicines).toHaveBeenCalledWith('query', 'Test', 31, 30)
  })

  it('validates before uploading or inserting a medicine', async () => {
    await expect(createMedicine({ ...input, name: '' }, image)).rejects.toBeInstanceOf(MedicineValidationError)
    expect(storage.saveMedicineImage).not.toHaveBeenCalled()
    expect(repository.createMedicine).not.toHaveBeenCalled()
  })

  it('removes a new image if the database insert fails', async () => {
    const failure = new Error('database unavailable')
    repository.createMedicine.mockRejectedValue(failure)
    await expect(createMedicine(input, image)).rejects.toBe(failure)
    expect(storage.removeMedicineImage).toHaveBeenCalledWith(newImageUrl)
  })

  it('returns invalid image errors with the submitted form data', async () => {
    storage.saveMedicineImage.mockRejectedValue(new Error('Vui lòng chọn ảnh hợp lệ.'))
    await expect(createMedicine(input, image)).rejects.toMatchObject({
      name: 'MedicineValidationError',
      input,
    })
    expect(repository.createMedicine).not.toHaveBeenCalled()
  })

  it('keeps the existing image when updating without a file', async () => {
    repository.updateMedicine.mockResolvedValue(existing)
    await expect(updateMedicine(existing.id, input)).resolves.toEqual(existing)
    expect(repository.updateMedicine).toHaveBeenCalledWith(existing.id, { ...input, image_url: existing.image_url })
    expect(storage.saveMedicineImage).not.toHaveBeenCalled()
    expect(storage.removeMedicineImage).not.toHaveBeenCalled()
  })

  it('removes the old image only after saving its replacement', async () => {
    repository.updateMedicine.mockImplementation(async () => {
      expect(storage.removeMedicineImage).not.toHaveBeenCalled()
      return { ...existing, image_url: newImageUrl }
    })
    await updateMedicine(existing.id, input, image)
    expect(repository.updateMedicine).toHaveBeenCalledWith(existing.id, { ...input, image_url: newImageUrl })
    expect(storage.removeMedicineImage).toHaveBeenCalledExactlyOnceWith(existing.image_url)
  })

  it('removes the replacement image and preserves the old one if an update fails', async () => {
    const failure = new Error('update failed')
    repository.updateMedicine.mockRejectedValue(failure)
    await expect(updateMedicine(existing.id, input, image)).rejects.toBe(failure)
    expect(storage.removeMedicineImage).toHaveBeenCalledExactlyOnceWith(newImageUrl)
  })

  it('cleans up an upload if the record disappears during an update', async () => {
    repository.updateMedicine.mockResolvedValue(undefined)
    await expect(updateMedicine(existing.id, input, image)).resolves.toBeUndefined()
    expect(storage.removeMedicineImage).toHaveBeenCalledExactlyOnceWith(newImageUrl)
  })

  it('preserves the old image URL and submitted fields on update validation errors', async () => {
    await expect(updateMedicine(existing.id, { ...input, name: '' })).rejects.toMatchObject({
      name: 'MedicineValidationError',
      input: { ...input, name: '', image_url: existing.image_url },
    })
    expect(repository.updateMedicine).not.toHaveBeenCalled()
  })

  it('does not upload or write when updating a missing record', async () => {
    repository.getMedicineById.mockResolvedValue(undefined)
    await expect(updateMedicine(existing.id, input, image)).resolves.toBeUndefined()
    expect(storage.saveMedicineImage).not.toHaveBeenCalled()
    expect(repository.updateMedicine).not.toHaveBeenCalled()
  })

  it('removes the image only after deleting its record', async () => {
    repository.deleteMedicine.mockImplementation(async () => {
      expect(storage.removeMedicineImage).not.toHaveBeenCalled()
      return existing
    })
    await expect(deleteMedicine(existing.id)).resolves.toEqual(existing)
    expect(storage.removeMedicineImage).toHaveBeenCalledWith(existing.image_url)
  })

  it('delegates related medicines lookup by category excluding the current slug', async () => {
    repository.findRelatedByCategory.mockResolvedValue([existing])
    await expect(findRelatedByCategory('Giảm đau · Hạ sốt', 'paracetamol', 3)).resolves.toEqual([existing])
    expect(repository.findRelatedByCategory).toHaveBeenCalledWith('Giảm đau · Hạ sốt', 'paracetamol', 3)
  })
})
