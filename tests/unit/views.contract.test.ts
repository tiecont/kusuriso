import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { hashPassword } from '../../src/helpers/password.js'

const adminPassword = 'super-strong-admin-password-123'
process.env.NODE_ENV = 'test'
process.env.PGUSER = 'medicine'
process.env.PGPASSWORD = 'test-database-secret'
process.env.PGDATABASE = 'medicine'
process.env.ADMIN_USER = 'test-admin'
process.env.ADMIN_PASSWORD_HASH = hashPassword(adminPassword)
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters'
process.env.COOKIE_SECURE = 'false'
process.env.MINIO_ENDPOINT = 'http://127.0.0.1:9000'
process.env.MINIO_PUBLIC_URL = 'http://127.0.0.1:9000'
process.env.MINIO_BUCKET = 'medicines'
process.env.MINIO_ACCESS_KEY = 'test-storage-user'
process.env.MINIO_SECRET_KEY = 'test-storage-password'

const primaryMed = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'paracetamol',
  name: 'Paracetamol',
  generic_name: 'Acetaminophen',
  brands: ['Panadol', 'Hapacol'],
  category: 'Giảm đau · Hạ sốt',
  summary: 'Giảm đau hạ sốt.',
  description: 'Mô tả paracetamol.',
  uses: 'Hạ sốt, giảm đau.',
  directions: 'Uống theo hướng dẫn.',
  side_effects: 'Buồn nôn nhẹ.',
  warnings: 'Không dùng quá liều.',
  image_url: null,
  featured: true,
  is_demo: true,
  created_at: new Date('2026-12-12T00:00:00.000Z'),
  updated_at: new Date('2026-12-13T00:00:00.000Z'),
}

const relatedMed = {
  ...primaryMed,
  id: '00000000-0000-4000-8000-000000000007',
  slug: 'metamizole',
  name: 'Metamizole',
  generic_name: 'Metamizole sodium',
  brands: ['Analgin'],
  featured: false,
}

vi.mock('../../src/repositories/medicine.repository.js', () => ({
  searchMedicines: vi.fn(async () => [primaryMed]),
  getCategories: vi.fn(async () => ['Giảm đau · Hạ sốt']),
  listMedicines: vi.fn(async () => [primaryMed]),
  getMedicineById: vi.fn(async () => primaryMed),
  getMedicineBySlug: vi.fn(async () => primaryMed),
  findRelatedByCategory: vi.fn(async () => [relatedMed]),
  getMedicinesBySlugs: vi.fn(async () => [primaryMed]),
  createMedicine: vi.fn(async () => primaryMed),
  updateMedicine: vi.fn(async () => primaryMed),
  deleteMedicine: vi.fn(async () => primaryMed),
}))

vi.mock('../../src/services/image-storage.service.js', () => ({
  isStorageReady: vi.fn(async () => true),
  saveMedicineImage: vi.fn(async () => 'http://127.0.0.1:9000/medicines/uploaded.jpg'),
  removeMedicineImage: vi.fn(async () => undefined),
}))

const { app } = await import('../../src/app.js')

describe('SSR views CSP and clinical features contract', () => {
  it('renders home and detail pages without inline scripts or inline style attributes', async () => {
    for (const url of ['/', '/?q=Panadol', '/thuoc/paracetamol', '/admin/login']) {
      const response = await request(app).get(url)
      expect(response.status).toBe(200)
      expect(response.text).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i)
      expect(response.text).not.toMatch(/\sstyle="/i)
    }
  })

  it('renders category illustration artwork, quick picks, compare controls, and related medicines', async () => {
    const home = await request(app).get('/')
    expect(home.text).toContain('/illustrations/analgesic.svg')
    expect(home.text).toContain('data-compare-toggle')
    expect(home.text).toContain('data-compare-dock')
    expect(home.text).toContain('data-compare-modal')
    expect(home.text).toContain('data-theme-toggle')

    const detail = await request(app).get('/thuoc/paracetamol')
    expect(detail.text).toContain('/illustrations/analgesic.svg')
    expect(detail.text).toContain('Thuốc cùng nhóm điều trị')
    expect(detail.text).toContain('Metamizole')
    expect(detail.text).toContain('In tờ thông tin')
    expect(detail.text).toContain('Sao chép hoạt chất')
  })
})
