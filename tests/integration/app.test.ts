import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { vi } from 'vitest'

process.env.NODE_ENV = 'test'
process.env.PGHOST ??= '127.0.0.1'
process.env.PGPORT ??= '5434'
process.env.PGUSER ??= 'medicine'
process.env.PGPASSWORD ??= 'medicine-local-password'
process.env.PGDATABASE ??= 'medicine'
process.env.ADMIN_USER = 'test-admin'
process.env.ADMIN_PASSWORD = 'test-admin-password-123'
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters'
process.env.COOKIE_SECURE = 'false'
process.env.MINIO_ENDPOINT = 'http://127.0.0.1:9000'
process.env.MINIO_PUBLIC_URL = 'http://127.0.0.1:9000'
process.env.MINIO_BUCKET = 'medicines'
process.env.MINIO_ACCESS_KEY = 'test-storage-user'
process.env.MINIO_SECRET_KEY = 'test-storage-password'

const { app } = await import('../../src/app.js')
const { migrateDatabase, pool, seedDatabase } = await import('../../src/database/database.js')
const imageStorage = await import('../../src/services/image-storage.service.js')
const origin = 'http://localhost'

beforeAll(async () => {
  await migrateDatabase()
  await seedDatabase()
})
afterAll(async () => {
  await pool.end()
})

describe('search safety', () => {
  it('serves static assets at their existing URLs', async () => {
    for (const [path, contentType] of [
      ['/styles.css', 'text/css'],
      ['/app.js', 'javascript'],
      ['/medicine-photo.jpg', 'image/jpeg'],
    ]) {
      const asset = await request(app).get(path)
      expect(asset.status).toBe(200)
      expect(asset.headers['content-type']).toContain(contentType)
    }
  })
  it('renders web search and detail pages', async () => {
    const page = await request(app).get('/').query({ q: 'Panadol' })
    expect(page.status).toBe(200)
    expect(page.text).toContain('Paracetamol')
    const detail = await request(app).get('/thuoc/paracetamol')
    expect(detail.status).toBe(200)
    expect(detail.text).toContain('Acetaminophen')
    expect((await request(app).get('/thuoc/missing-medicine')).status).toBe(404)
  })
  it('keeps legacy and v1 detail/by-slug responses and route ordering', async () => {
    for (const prefix of ['/api/medicines', '/api/v1/medicines']) {
      const result = await request(app).get(`${prefix}/by-slug`).query({ slugs: 'ibuprofen,paracetamol' })
      expect(result.status).toBe(200)
      expect(result.body.map((medicine: { slug: string }) => medicine.slug)).toEqual(['ibuprofen', 'paracetamol'])
      const detail = await request(app).get(`${prefix}/paracetamol`)
      expect(detail.status).toBe(200)
      expect(detail.body).toHaveProperty(prefix.includes('/v1/') ? 'genericName' : 'generic_name', 'Acetaminophen')
      expect(detail.body).not.toHaveProperty('id')
      expect((await request(app).get(`${prefix}/missing-medicine`)).status).toBe(404)
    }
  })
  it.each(['paracetamol', 'acetaminophen', 'Panadol'])('finds Paracetamol by %s', async (query) => {
    const result = await request(app).get('/api/medicines').query({ q: query })
    expect(result.status).toBe(200)
    expect(result.body.some((medicine: { slug: string }) => medicine.slug === 'paracetamol')).toBe(true)
  })
  it('does not match warning and side effect text', async () => {
    const result = await request(app).get('/api/medicines').query({ q: 'khó thở' })
    expect(result.status).toBe(200)
    expect(result.body.map((medicine: { slug: string }) => medicine.slug)).not.toContain('ibuprofen')
    expect(result.body.map((medicine: { slug: string }) => medicine.slug)).not.toContain('amoxicillin')
  })
  it('supports v1 pagination without exposing internal fields', async () => {
    const result = await request(app).get('/api/v1/medicines').query({ limit: 1, offset: 0 })
    expect(result.status).toBe(200)
    expect(result.body).toHaveLength(1)
    expect(result.body[0]).toHaveProperty('slug')
    expect(result.body[0]).toHaveProperty('genericName')
    expect(result.body[0]).not.toHaveProperty('generic_name')
    expect(result.body[0]).not.toHaveProperty('id')
    expect(result.body[0]).not.toHaveProperty('created_at')
    expect(
      (
        await request(app)
          .get('/api/v1/medicines')
          .query({ q: 'x'.repeat(121) })
      ).status,
    ).toBe(400)
    expect((await request(app).get('/api/v1/medicines').query({ limit: 0 })).status).toBe(400)
  })
  it('connects through DATABASE_URL despite conflicting PG host fields', async () => {
    const { parseConfig } = await import('../../src/config/env.js')
    const database = parseConfig({
      ...process.env,
      PGHOST: 'invalid.example',
      DATABASE_URL: `postgres://${process.env.PGUSER}:${process.env.PGPASSWORD}@127.0.0.1:${process.env.PGPORT}/${process.env.PGDATABASE}`,
    }).database
    const { Pool } = await import('pg')
    const separatePool = new Pool(database)
    try {
      expect((await separatePool.query('SELECT 1 AS connected')).rows[0].connected).toBe(1)
    } finally {
      await separatePool.end()
    }
  })
})

describe('admin and HTTP boundaries', () => {
  it('supports the admin create, edit and delete workflow', async () => {
    const login = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=test-admin-password-123')
    const cookie = login.headers['set-cookie']
    expect((await request(app).get('/admin/new').set('Cookie', cookie)).status).toBe(200)
    const fields = {
      name: 'Layer workflow test',
      generic_name: 'Layer generic',
      brands: 'Brand one,Brand two',
      category: 'Test',
      summary: 'Summary',
      description: 'Description',
      uses: 'Uses',
      directions: 'Directions',
      side_effects: 'Effects',
      warnings: 'Warnings',
    }
    let id: string | undefined
    try {
      const created = await request(app)
        .post('/admin/new')
        .set('Host', 'localhost')
        .set('Origin', origin)
        .set('Cookie', cookie)
        .type('form')
        .send(fields)
      expect(created.headers.location).toBe('/admin?status=created')
      const { rows } = await pool.query<{ id: string; slug: string }>(
        'SELECT id, slug FROM medicines WHERE name = $1',
        [fields.name],
      )
      id = rows[0]?.id
      expect(id).toBeDefined()
      const edit = await request(app).get(`/admin/${id}/edit`).set('Cookie', cookie)
      expect(edit.status).toBe(200)
      expect(edit.text).toContain(fields.name)
      const invalid = await request(app)
        .post(`/admin/${id}`)
        .set('Host', 'localhost')
        .set('Origin', origin)
        .set('Cookie', cookie)
        .type('form')
        .send({ ...fields, summary: '' })
      expect(invalid.status).toBe(400)
      expect(invalid.text).toContain(fields.name)
      expect(invalid.text).toContain(`/admin/${id}`)
      const updated = await request(app)
        .post(`/admin/${id}`)
        .set('Host', 'localhost')
        .set('Origin', origin)
        .set('Cookie', cookie)
        .type('form')
        .send({ ...fields, name: 'Updated workflow test' })
      expect(updated.headers.location).toBe('/admin?status=saved')
      expect((await request(app).get(`/api/v1/medicines/${rows[0].slug}`)).body.name).toBe('Updated workflow test')
      const deleted = await request(app)
        .post(`/admin/${id}/delete`)
        .set('Host', 'localhost')
        .set('Origin', origin)
        .set('Cookie', cookie)
      expect(deleted.headers.location).toBe('/admin?status=deleted')
      expect((await request(app).get(`/api/v1/medicines/${rows[0].slug}`)).status).toBe(404)
    } finally {
      if (id) await pool.query('DELETE FROM medicines WHERE id = $1', [id])
    }
  })
  it('redirects authenticated login pages and clears the session on logout', async () => {
    const login = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=test-admin-password-123')
    const cookie = login.headers['set-cookie']
    expect((await request(app).get('/admin/login').set('Cookie', cookie)).headers.location).toBe('/admin')
    const logout = await request(app)
      .post('/admin/logout')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', cookie)
    expect(logout.headers.location).toBe('/')
    expect(logout.headers['set-cookie'][0]).toContain('kusuriso_admin=;')
  })
  it('treats malformed session cookies as unauthenticated', async () => {
    expect((await request(app).get('/admin').set('Cookie', 'kusuriso_admin=%')).headers.location).toBe('/admin/login')
  })
  it('protects admin and supports login', async () => {
    expect((await request(app).get('/admin')).status).toBe(302)
    const failed = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=wrong')
    expect(failed.headers.location).toBe('/admin/login?error=1')
    const success = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=test-admin-password-123')
    expect(success.status).toBe(302)
    expect(success.headers['set-cookie']).toBeDefined()
  })
  it('rejects foreign origins and invalid UUIDs', async () => {
    const login = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=test-admin-password-123')
    const cookie = login.headers['set-cookie']
    expect(
      (await request(app).post('/admin/new').set('Origin', 'https://foreign.example').set('Cookie', cookie)).status,
    ).toBe(403)
    expect((await request(app).get('/admin/not-a-uuid/edit').set('Cookie', cookie)).status).toBe(400)
    expect(
      (
        await request(app)
          .post('/admin/not-a-uuid')
          .set('Host', 'localhost')
          .set('Origin', origin)
          .set('Cookie', cookie)
      ).status,
    ).toBe(400)
    expect(
      (
        await request(app)
          .post('/admin/not-a-uuid/delete')
          .set('Host', 'localhost')
          .set('Origin', origin)
          .set('Cookie', cookie)
      ).status,
    ).toBe(400)
  })
  it('renders four admin table cells per row', async () => {
    const login = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=test-admin-password-123')
    const page = await request(app).get('/admin').set('Cookie', login.headers['set-cookie'])
    expect(page.status).toBe(200)
    expect(page.text).toMatch(/<tr>\s*<td>[\s\S]*?<\/td>\s*<td>[\s\S]*?<\/td>\s*<td>[\s\S]*?<\/td>\s*<td>/)
  })
  it('rejects disguised image content and preserves form data on validation errors', async () => {
    const login = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=test-admin&password=test-admin-password-123')
    const cookie = login.headers['set-cookie']
    const invalid = await request(app)
      .post('/admin/new')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', cookie)
      .send('name=Kept+name')
    expect(invalid.status).toBe(400)
    expect(invalid.text).toContain('Kept name')
    const fake = await request(app)
      .post('/admin/new')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .set('Cookie', cookie)
      .field('name', 'Upload test')
      .field('category', 'Test')
      .field('summary', 'Summary')
      .field('description', 'Description')
      .field('uses', 'Uses')
      .field('directions', 'Directions')
      .field('side_effects', 'Effects')
      .field('warnings', 'Warnings')
      .attach('image', Buffer.from('not an image'), { filename: 'fake.jpg', contentType: 'image/jpeg' })
    expect(fake.status).toBe(400)
    expect(fake.text).toContain('Upload test')
    expect(fake.text).toContain('Vui lòng chọn ảnh')
  })
  it('sets headers and distinguishes health from readiness', async () => {
    const storageMock = vi.spyOn(imageStorage, 'isStorageReady').mockResolvedValue(true)
    try {
      const page = await request(app).get('/healthz').set('X-Request-Id', 'ci-health-check')
      expect(page.status).toBe(200)
      expect(page.headers['x-request-id']).toBe('ci-health-check')
      expect(page.headers['x-powered-by']).toBeUndefined()
      expect(page.headers['content-security-policy']).toContain("default-src 'self'")
      expect((await request(app).get('/health/live')).status).toBe(200)
      expect((await request(app).get('/readyz')).status).toBe(200)
      expect((await request(app).get('/health/ready')).status).toBe(200)

      const webNotFound = await request(app).get('/does-not-exist')
      expect(webNotFound.status).toBe(404)
      expect(webNotFound.headers['content-type']).toContain('text/html')

      const apiNotFound = await request(app).get('/api/does-not-exist').set('X-Request-Id', 'ci-api-404')
      expect(apiNotFound.status).toBe(404)
      expect(apiNotFound.headers['content-type']).toContain('application/json')
      expect(apiNotFound.body).toEqual({ error: 'Không tìm thấy tài nguyên.', requestId: 'ci-api-404' })
    } finally {
      storageMock.mockRestore()
    }
  })
  it('reports readiness failure without failing liveness', async () => {
    const storageMock = vi.spyOn(imageStorage, 'isStorageReady').mockResolvedValue(true)
    const dbMock = vi.spyOn(pool, 'query').mockRejectedValueOnce(new Error('database down'))
    try {
      expect((await request(app).get('/readyz')).status).toBe(503)
      expect((await request(app).get('/healthz')).status).toBe(200)
      expect((await request(app).get('/health/live')).status).toBe(200)

      dbMock.mockRestore()
      storageMock.mockResolvedValue(false)
      expect((await request(app).get('/readyz')).status).toBe(503)
      expect((await request(app).get('/health/ready')).status).toBe(503)
      expect((await request(app).get('/health/live')).status).toBe(200)
    } finally {
      dbMock.mockRestore()
      storageMock.mockRestore()
    }
  })
  it('limits repeated login attempts', async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const response = await request(app)
        .post('/admin/login')
        .set('Host', 'localhost')
        .set('Origin', origin)
        .send('username=rate-limit-target&password=wrong')
      expect(response.status).toBe(302)
    }
    const blocked = await request(app)
      .post('/admin/login')
      .set('Host', 'localhost')
      .set('Origin', origin)
      .send('username=rate-limit-target&password=wrong')
    expect(blocked.status).toBe(429)
  })
})
