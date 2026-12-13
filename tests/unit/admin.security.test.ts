import { afterEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { hashPassword } from '../../src/helpers/password.js'

const adminPassword = 'super-strong-admin-password-123'
const adminPasswordHash = hashPassword(adminPassword)

process.env.NODE_ENV = 'test'
process.env.PGUSER = 'medicine'
process.env.PGPASSWORD = 'test-database-secret'
process.env.PGDATABASE = 'medicine'
process.env.ADMIN_USER = 'test-admin'
process.env.ADMIN_PASSWORD = 'unused-plaintext-password'
process.env.ADMIN_PASSWORD_HASH = adminPasswordHash
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters'
process.env.COOKIE_SECURE = 'false'
process.env.MINIO_ENDPOINT = 'http://127.0.0.1:9000'
process.env.MINIO_PUBLIC_URL = 'http://127.0.0.1:9000'
process.env.MINIO_BUCKET = 'medicines'
process.env.MINIO_ACCESS_KEY = 'test-storage-user'
process.env.MINIO_SECRET_KEY = 'test-storage-password'

const sampleId = '11111111-1111-4111-8111-111111111111'
const sampleMedicine = {
  id: sampleId,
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

vi.mock('../../src/repositories/medicine.repository.js', () => ({
  searchMedicines: vi.fn(async () => [sampleMedicine]),
  getCategories: vi.fn(async () => ['Giảm đau']),
  listMedicines: vi.fn(async () => [sampleMedicine]),
  getMedicineById: vi.fn(async (id: string) => (id === sampleId ? sampleMedicine : undefined)),
  getMedicineBySlug: vi.fn(async () => sampleMedicine),
  findRelatedByCategory: vi.fn(async () => []),
  getMedicinesBySlugs: vi.fn(async () => [sampleMedicine]),
  createMedicine: vi.fn(async () => sampleMedicine),
  updateMedicine: vi.fn(async () => sampleMedicine),
  deleteMedicine: vi.fn(async () => sampleMedicine),
}))

vi.mock('../../src/services/image-storage.service.js', () => ({
  isStorageReady: vi.fn(async () => true),
  saveMedicineImage: vi.fn(async () => 'http://127.0.0.1:9000/medicines/uploaded.jpg'),
  removeMedicineImage: vi.fn(async () => undefined),
}))

const { app } = await import('../../src/app.js')
const origin = 'http://localhost'

function extractCsrfValues(html: string): string[] {
  return [...html.matchAll(/<input[^>]*name="_csrf"[^>]*value="([^"]+)"/g)].map((match) => match[1]!)
}

function cookiePair(setCookieHeaders: string[] | string | undefined): string[] {
  if (!setCookieHeaders) return []
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders]
  return list.map((header) => header.split(';')[0]!)
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('admin SSR CSRF and hashed password security flow', () => {
  it('renders _csrf tokens across SSR admin forms, validates multipart CSRF, and blocks replayed logout JWTs', async () => {
    // 1. Login form renders _csrf and sets csrf cookie
    const loginPage = await request(app).get('/admin/login')
    expect(loginPage.status).toBe(200)
    const loginTokens = extractCsrfValues(loginPage.text)
    expect(loginTokens).toHaveLength(1)
    const csrfToken = loginTokens[0]!
    const csrfCookies = cookiePair(loginPage.headers['set-cookie'])

    // 2. Missing CSRF on login returns 403
    const missingCsrfLogin = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .type('form')
      .send({ username: 'test-admin', password: adminPassword })
    expect(missingCsrfLogin.status).toBe(403)

    // 3. Plaintext ADMIN_PASSWORD is ignored when ADMIN_PASSWORD_HASH is configured
    const plaintextAttempt = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', csrfCookies)
      .type('form')
      .send({ _csrf: csrfToken, username: 'test-admin', password: 'unused-plaintext-password' })
    expect(plaintextAttempt.status).toBe(302)
    expect(plaintextAttempt.headers.location).toBe('/admin/login?error=1')

    // 4. Valid password matching ADMIN_PASSWORD_HASH + valid CSRF logs in
    const login = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', csrfCookies)
      .type('form')
      .send({ _csrf: csrfToken, username: 'test-admin', password: adminPassword })
    expect(login.status).toBe(302)
    expect(login.headers.location).toBe('/admin')

    const adminCookies = cookiePair(login.headers['set-cookie'])
    const allCookies = [...csrfCookies, ...adminCookies]

    // 5. Admin list, CSV export, new, edit, and public home (for logout form)
    const unauthCsv = await request(app).get('/admin/export.csv')
    expect(unauthCsv.status).toBe(302)
    expect(unauthCsv.headers.location).toBe('/admin/login')

    const authCsv = await request(app).get('/admin/export.csv').set('Cookie', allCookies)
    expect(authCsv.status).toBe(200)
    expect(authCsv.headers['content-type']).toContain('text/csv')
    expect(authCsv.headers['content-disposition']).toContain('kusuriso-medicines.csv')
    expect(authCsv.text.startsWith('\uFEFF')).toBe(true)
    expect(authCsv.text).toContain('paracetamol,Paracetamol,Acetaminophen')

    for (const path of ['/admin', '/admin/new', `/admin/${sampleId}/edit`, '/']) {
      const page = await request(app).get(path).set('Cookie', allCookies)
      expect(page.status).toBe(200)
      const tokens = extractCsrfValues(page.text)
      expect(tokens.length).toBeGreaterThan(0)
      expect(tokens.every((token) => token === csrfToken)).toBe(true)
    }

    // 6. Multipart upload without CSRF returns 403, with _csrf or x-csrf-token succeeds
    const noCsrfMultipart = await request(app)
      .post('/admin/new')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', allCookies)
      .field('name', 'No CSRF')
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'a.png', contentType: 'image/png' })
    expect(noCsrfMultipart.status).toBe(403)

    const validMultipart = await request(app)
      .post('/admin/new')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', allCookies)
      .field('_csrf', csrfToken)
      .field('name', 'Valid Multipart')
      .field('category', 'Giảm đau')
      .field('summary', 'Tóm tắt')
      .field('description', 'Mô tả')
      .field('uses', 'Công dụng')
      .field('directions', 'Cách dùng')
      .field('side_effects', 'Tác dụng phụ')
      .field('warnings', 'Lưu ý')
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'a.png', contentType: 'image/png' })
    expect(validMultipart.status).toBe(302)
    expect(validMultipart.headers.location).toBe('/admin?status=created')

    const validHeaderMultipart = await request(app)
      .post(`/admin/${sampleId}`)
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', allCookies)
      .set('x-csrf-token', csrfToken)
      .field('name', 'Updated via header')
      .field('category', 'Giảm đau')
      .field('summary', 'Tóm tắt')
      .field('description', 'Mô tả')
      .field('uses', 'Công dụng')
      .field('directions', 'Cách dùng')
      .field('side_effects', 'Tác dụng phụ')
      .field('warnings', 'Lưu ý')
    expect(validHeaderMultipart.status).toBe(302)
    expect(validHeaderMultipart.headers.location).toBe('/admin?status=saved')

    // 7. Logout revokes JWT; replaying the pre-logout JWT redirects to /admin/login
    const logout = await request(app)
      .post('/admin/logout')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', allCookies)
      .type('form')
      .send({ _csrf: csrfToken })
    expect(logout.status).toBe(302)
    expect(logout.headers.location).toBe('/')

    const replayGet = await request(app).get('/admin').set('Cookie', adminCookies)
    expect(replayGet.status).toBe(302)
    expect(replayGet.headers.location).toBe('/admin/login')
  })
})
