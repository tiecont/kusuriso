import { describe, expect, it } from 'vitest'
import { buildMedicinesCsv, escapeCsvCell } from '../../src/helpers/csv.js'
import type { Medicine } from '../../src/models/medicine.model.js'

describe('CSV escaping and formula-injection protection', () => {
  it('prefixes dangerous spreadsheet formula triggers (=, +, -, @, tab, CR) with single quote', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"')
    expect(escapeCsvCell('+1+1')).toBe("'+1+1")
    expect(escapeCsvCell('-2*3')).toBe("'-2*3")
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1")
    expect(escapeCsvCell('\r=1+1')).toBe('"\'\r=1+1"')
  })

  it('quotes cells containing commas, quotes, or newlines per RFC 4180', () => {
    expect(escapeCsvCell('Panadol, Hapacol')).toBe('"Panadol, Hapacol"')
    expect(escapeCsvCell('Say "hello"')).toBe('"Say ""hello"""')
    expect(escapeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"')
    expect(escapeCsvCell(null)).toBe('')
    expect(escapeCsvCell(undefined)).toBe('')
  })

  it('builds a UTF-8 BOM CSV document with headers and sanitized medicine rows', () => {
    const medicines: Medicine[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        slug: 'paracetamol',
        name: 'Paracetamol',
        generic_name: 'Acetaminophen',
        brands: ['Panadol', 'Hapacol'],
        category: 'Giảm đau · Hạ sốt',
        summary: '=HYPERLINK("http://evil.test","Click")',
        description: 'Thuốc giảm đau, hạ sốt.',
        uses: 'Hạ sốt',
        directions: 'Uống theo hướng dẫn',
        side_effects: 'Hiếm gặp',
        warnings: '+Không dùng quá liều',
        image_url: null,
        featured: true,
        is_demo: true,
        created_at: new Date('2026-12-12T00:00:00.000Z'),
        updated_at: new Date('2026-12-13T00:00:00.000Z'),
      },
    ]

    const csv = buildMedicinesCsv(medicines)
    expect(csv.startsWith('\uFEFF')).toBe(true)
    const lines = csv.slice(1).trimEnd().split('\r\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('Slug,Tên thuốc,Hoạt chất')
    expect(lines[1]).toContain('paracetamol,Paracetamol,Acetaminophen,Panadol; Hapacol,Giảm đau · Hạ sốt')
    expect(lines[1]).toContain('"\'=HYPERLINK(""http://evil.test"",""Click"")"')
    expect(lines[1]).toContain("'+Không dùng quá liều")
    expect(lines[1]).toContain(',Có,Có,2026-12-13T00:00:00.000Z')
  })
})
