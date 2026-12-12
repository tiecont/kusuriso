import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Medicine } from '../../src/models/medicine.model.js'

const medicineService = vi.hoisted(() => ({
  searchMedicines: vi.fn(),
  getMedicinesBySlugs: vi.fn(),
  getMedicineBySlug: vi.fn(),
}))

vi.mock('../../src/services/medicine.service.js', () => medicineService)

const { default: apiRoutes } = await import('../../src/routes/medicine.api.routes.js')

const sampleMedicine: Medicine = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'paracetamol',
  name: 'Paracetamol',
  generic_name: 'Acetaminophen',
  brands: ['Panadol'],
  category: 'Giảm đau',
  summary: 'Giảm đau hạ sốt.',
  description: 'Mô tả.',
  uses: 'Hạ sốt.',
  directions: 'Uống theo hướng dẫn.',
  side_effects: 'Hiếm gặp.',
  warnings: 'Không quá liều.',
  image_url: null,
  featured: false,
  is_demo: false,
  created_at: new Date('2026-01-01T00:00:00.000Z'),
  updated_at: new Date('2026-01-01T00:00:00.000Z'),
}

const app = express()
app.use(apiRoutes)

beforeEach(() => {
  vi.resetAllMocks()
})

describe('medicine API controller', () => {
  it('maps /api/v1/medicines to camelCase PublicMedicine and /api/medicines to legacy shape', async () => {
    medicineService.searchMedicines.mockResolvedValue([sampleMedicine])

    const v1 = await request(app).get('/api/v1/medicines').query({ q: '  Panadol  ', category: 'Giảm đau', limit: 999 })
    expect(v1.status).toBe(200)
    expect(medicineService.searchMedicines).toHaveBeenCalledWith('Panadol', 'Giảm đau', 50, 0)
    expect(v1.body).toEqual([
      {
        slug: 'paracetamol',
        name: 'Paracetamol',
        genericName: 'Acetaminophen',
        brands: ['Panadol'],
        category: 'Giảm đau',
        summary: 'Giảm đau hạ sốt.',
        description: 'Mô tả.',
        uses: 'Hạ sốt.',
        directions: 'Uống theo hướng dẫn.',
        sideEffects: 'Hiếm gặp.',
        warnings: 'Không quá liều.',
        imageUrl: null,
        featured: false,
        isDemo: false,
      },
    ])

    const legacy = await request(app).get('/api/medicines')
    expect(legacy.status).toBe(200)
    expect(medicineService.searchMedicines).toHaveBeenLastCalledWith('', '', 30, 0)
    expect(legacy.body[0]).toHaveProperty('generic_name', 'Acetaminophen')
    expect(legacy.body[0]).toHaveProperty('side_effects', 'Hiếm gặp.')
    expect(legacy.body[0]).not.toHaveProperty('id')
  })

  it('returns 400 when search query exceeds 120 characters', async () => {
    const response = await request(app)
      .get('/api/v1/medicines')
      .query({ q: 'a'.repeat(121) })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Từ khóa tối đa 120 ký tự.' })
    expect(medicineService.searchMedicines).not.toHaveBeenCalled()
  })

  it.each([
    { limit: '0' },
    { limit: '-5' },
    { limit: '1.5' },
    { limit: 'abc' },
    { limit: '' },
    { offset: '-1' },
    { offset: '2.5' },
    { offset: 'xyz' },
  ])('returns 400 for invalid pagination query %o', async (query) => {
    const response = await request(app).get('/api/v1/medicines').query(query)

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Phân trang không hợp lệ.' })
    expect(medicineService.searchMedicines).not.toHaveBeenCalled()
  })

  it('filters empty slugs and caps by-slug queries at 50 items', async () => {
    medicineService.getMedicinesBySlugs.mockResolvedValue([sampleMedicine])
    const slugs = Array.from({ length: 55 }, (_, index) => `med-${index}`)
      .concat(['', ''])
      .join(',')

    const response = await request(app).get('/api/v1/medicines/by-slug').query({ slugs })

    expect(response.status).toBe(200)
    expect(medicineService.getMedicinesBySlugs).toHaveBeenCalledWith(
      Array.from({ length: 50 }, (_, index) => `med-${index}`),
    )
    expect(response.body[0]).toHaveProperty('genericName', 'Acetaminophen')
  })

  it('returns 404 when medicine detail slug is not found and 200 when found', async () => {
    medicineService.getMedicineBySlug.mockResolvedValueOnce(undefined).mockResolvedValueOnce(sampleMedicine)

    const missing = await request(app).get('/api/v1/medicines/unknown-slug')
    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ error: 'Không tìm thấy thuốc.' })

    const found = await request(app).get('/api/medicines/paracetamol')
    expect(found.status).toBe(200)
    expect(found.body).toHaveProperty('generic_name', 'Acetaminophen')
  })
})
